import React from "react";
import { createRoot } from "react-dom/client";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { Theme } from "@astryxdesign/core/theme";
import { themes, defaultThemeSlug } from "./astryx-themes.js";
import { App } from "./App.jsx";
import "./styles.css";

if (new URLSearchParams(location.search).has("social-preview")) document.documentElement.classList.add("social-preview");

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Theme theme={themes[defaultThemeSlug]} mode="dark">
      <App />
    </Theme>
  </React.StrictMode>,
);
