"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ThaliOS rendering failed", { digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          background: "#fafaf9",
          color: "#1c1917",
          fontFamily: "system-ui",
          padding: "3rem",
        }}
      >
        <main>
          <h1>ThaliOS couldn’t load</h1>
          <p>
            Try again, or contact your administrator if the problem continues.
          </p>
          <button type="button" onClick={reset}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
