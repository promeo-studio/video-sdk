import React from "react";

const darkLogo = new URL("./brand/promeo-wordmark-dark.png", import.meta.url).href;
const lightLogo = new URL("./brand/promeo-wordmark-light.png", import.meta.url).href;

export function PromeoBrand() {
  return (
    <span className="vs-brand-lockup">
      <span className="vs-brand-images" role="img" aria-label="Promeo">
        <img className="vs-logo-dark" src={darkLogo} alt="" width={420} height={111} />
        <img className="vs-logo-light" src={lightLogo} alt="" width={420} height={111} />
      </span>
      <small>VIDEO STUDIO</small>
    </span>
  );
}
