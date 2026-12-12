use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

// All transitions happen under the same mutex. Only the hot write loop reads
// the atomic flag without locking. No I/O or window calls hold this mutex.
#[derive(Default)]
pub(crate) struct Session {
    task: Option<Task>,
    closing: bool,
}

enum Task {
    Writing { id: u32, cancelled: Arc<AtomicBool> },
    Committing,
}

impl Session {
    pub fn start(&mut self, id: u32) -> Option<Arc<AtomicBool>> {
        if self.closing || self.task.is_some() {
            return None;
        }
        let cancelled = Arc::new(AtomicBool::new(false));
        self.task = Some(Task::Writing {
            id,
            cancelled: cancelled.clone(),
        });
        Some(cancelled)
    }

    pub fn cancel(&self, request_id: u32) -> bool {
        if let Some(Task::Writing { id, cancelled }) = &self.task
            && *id == request_id
        {
            cancelled.store(true, Ordering::Relaxed);
            return true;
        }
        false
    }

    pub fn begin_commit(&mut self) -> bool {
        if let Some(Task::Writing { cancelled, .. }) = &self.task
            && !cancelled.load(Ordering::Relaxed)
        {
            self.task = Some(Task::Committing);
            return true;
        }
        false
    }

    /// An active task must finish cleaning up or committing before the window closes.
    pub fn defer_close(&mut self) -> bool {
        self.closing = true;
        if let Some(Task::Writing { cancelled, .. }) = &self.task {
            cancelled.store(true, Ordering::Relaxed);
        }
        self.task.is_some()
    }

    /// Returns whether a pending close should now proceed.
    pub fn finish(&mut self) -> bool {
        self.task = None;
        self.closing
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_current_writing_task_can_be_cancelled() {
        let mut session = Session::default();
        let flag = session.start(7).unwrap();
        assert!(session.start(8).is_none());
        assert!(session.cancel(7));
        assert!(session.cancel(7));
        assert!(flag.load(Ordering::Relaxed));
        assert!(!session.begin_commit());
        assert!(!session.finish());
        let new_flag = session.start(8).unwrap();
        assert!(!session.cancel(7));
        assert!(!new_flag.load(Ordering::Relaxed));
        assert!(session.begin_commit());
        assert!(!session.cancel(8));
        assert!(!session.finish());
    }

    #[test]
    fn close_while_writing_cancels_and_prevents_new_work() {
        let mut session = Session::default();
        let flag = session.start(1).unwrap();
        assert!(session.defer_close());
        assert!(session.defer_close());
        assert!(flag.load(Ordering::Relaxed));
        assert!(!session.begin_commit());
        assert!(session.finish());
        assert!(!session.defer_close());
        assert!(session.start(2).is_none());
    }

    #[test]
    fn close_during_commit_waits_without_cancelling() {
        let mut session = Session::default();
        let flag = session.start(4).unwrap();
        assert!(session.begin_commit());
        assert!(session.defer_close());
        assert!(!flag.load(Ordering::Relaxed));
        assert!(session.finish());
        assert!(!session.defer_close());
    }
}
