import { useEffect, useState } from "react";
import { calculateViewportScale } from "../viewport";

export function useViewportScale() {
  const [scale, setScale] = useState(() =>
    calculateViewportScale(window.innerWidth, window.innerHeight),
  );

  useEffect(() => {
    let animationFrame = 0;
    function updateScale() {
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => {
        setScale(calculateViewportScale(window.innerWidth, window.innerHeight));
      });
    }

    window.addEventListener("resize", updateScale);
    return () => {
      window.removeEventListener("resize", updateScale);
      cancelAnimationFrame(animationFrame);
    };
  }, []);

  return scale;
}
