import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { DevCards } from "./dev-cards/DevCards";
import { useHashRoute } from "./dev-cards/useHashRoute";
import "@sentinel/card-ui/tokens.css";

function Root() {
  const hash = useHashRoute();
  return hash.startsWith("#/dev/cards") ? <DevCards /> : <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
