"use client";

import { useEffect } from "react";

const LOCAL_REACT_URL = "http://localhost:5173/";

export default function ShieldAIPage() {
  useEffect(() => {
    // Open the local React app in a new tab/window
    window.open(LOCAL_REACT_URL, "_blank");
  }, []);

  return (
    <div style={{ padding: "2rem" }}>
      <h2>ShieldAI Page</h2>
      <p>
        Opening the AI React app in a new window... <br />
        If it didn’t open automatically,{" "}
        <a href={LOCAL_REACT_URL} target="_blank" rel="noopener noreferrer">
          click here
        </a>.
      </p>
    </div>
  );
}
