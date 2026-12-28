import React from "react";

const paths = {
  mark: "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4ZM9 9h6m-3-3v6",
  folder: "M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v1M3 19l2.5-8h17l-2.4 8a1.5 1.5 0 0 1-1.5 1H4a1 1 0 0 1-1-1Z",
  save: "M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  pages: "M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11",
  arrowUp: "M12 20V4M5 11l7-7 7 7",
  arrowDown: "M12 4v16M5 13l7 7 7-7",
  down: "m6 9 6 6 6-6",
  left: "m15 6-6 6 6 6", right: "m9 6 6 6-6 6",
  play: "M6.5 4.5Q6.5 3 8 4l12 7q1.5 1 0 2L8 20q-1.5 1-1.5-.5Z",
  pause: "M6 4h3.8v16H6zM14.2 4H18v16h-3.8z",
  volume: "M3 9h4l5-4v14l-5-4H3ZM16 9q2.8 3 0 6M19 6q5 6 0 12",
  muted: "M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  check: "m5 12 4 4 10-10",
  cc: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM10 10a2.6 2.6 0 1 0 0 4m8-4a2.6 2.6 0 1 0 0 4",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
  shrink: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
  close: "m6 6 12 12M6 18 18 6",
};

export function PlayerIcon({ name, size = 19 }: { name: keyof typeof paths; size?: number }) {
  const filled = name === "play" || name === "pause";
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"}
    stroke={filled ? "none" : "currentColor"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>;
}
