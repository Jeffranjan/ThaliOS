import type { Transition } from "motion/react";

export const motionDurations = {
  press: 0.1,
  hover: 0.14,
  micro: 0.17,
  enterExit: 0.2,
  dialog: 0.22,
  success: 0.32,
} as const;

export const easeOut = [0.22, 1, 0.36, 1] as const;

export const snappySpring: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.8,
};

export const layoutSpring: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 36,
  mass: 0.85,
};

export const successSpring: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 28,
  mass: 0.85,
};

export const microFadeTransition: Transition = {
  duration: motionDurations.micro,
  ease: easeOut,
};

export const enterExitTransition: Transition = {
  duration: motionDurations.enterExit,
  ease: easeOut,
};
