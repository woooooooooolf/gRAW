mod error;
mod generator;
pub(crate) mod model;
mod output;
mod packing;
mod patterns;

pub use error::GenerationError;
pub use generator::{GenerationProgress, GenerationResult, generate_for_gui, generate_to_path};
pub use model::{FrameLayout, RawConfig};

#[cfg(test)]
mod generator_tests;
