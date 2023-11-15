import React, { useState } from "react";
import MilkCrateViewer from "./MilkCrateViewer";
import "./App.css";

function App() {
  const [color, setColor] = useState("#ff0000"); // Start with red

  return (
    <div>
      <MilkCrateViewer color={color} />
      {/* Add UI elements to change color */}
      <button
        style={{ background: "white" }}
        className="button-change"
        onClick={() => setColor("#00ff00")}
      >
        Change to Green
      </button>
    </div>
  );
}

export default App;
