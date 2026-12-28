// The card's styles. Only the water, the lit heater and the bar have colour of their own; everything else uses the
// theme's variables, so light and dark themes work.
import { css, unsafeCSS } from 'lit';
import { ALARM_COLOR, IDLE_COLOR, LOSS_COLOR, RECOVERY_COLOR, WARNING_COLOR } from '../lib/colors';

export const cardStyles = css`
  :host {
    display: block;
    height: 100%;
    /* The colours that mix a theme colour, as a plain theme colour for a browser without color-mix(). */
    --hwt-warning: var(--warning-color, #ffa600);
    --hwt-alarm: var(--error-color, #db4437);
    --hwt-loss: var(--secondary-text-color);
    --hwt-idle: var(--secondary-text-color);
    --hwt-bar-border: var(--divider-color);
  }
  .heater {
    --hwt-recovery: var(--warning-color, #ffa600);
  }
  /* A declaration with var() is not dropped where color-mix() is unknown, so the mixes need the condition. */
  @supports (color: color-mix(in oklab, red, blue)) {
    :host {
      --hwt-warning: ${unsafeCSS(WARNING_COLOR)};
      --hwt-alarm: ${unsafeCSS(ALARM_COLOR)};
      --hwt-loss: ${unsafeCSS(LOSS_COLOR)};
      --hwt-idle: ${unsafeCSS(IDLE_COLOR)};
      --hwt-bar-border: color-mix(in srgb, var(--secondary-text-color) 50%, transparent);
    }
    .heater {
      --hwt-recovery: ${unsafeCSS(RECOVERY_COLOR)};
    }
  }
  ha-card {
    box-sizing: border-box;
    height: 100%;
  }
  .name {
    padding: 16px;
  }

  /* Figures and the sensor's label are buttons when an entity is behind them. */
  button {
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  button.row {
    width: 100%;
    text-align: left;
  }
  button:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .marker-target {
    position: absolute;
    height: 24px;
    margin-top: -12px;
    cursor: pointer;
  }
  .sample-note {
    margin-top: 6px;
    text-align: right;
    font-size: 12px;
    color: var(--secondary-text-color);
  }
  .card {
    padding: 12px 16px;
    font-size: 14px;
    line-height: 1.35;
    color: var(--primary-text-color);
    container-type: inline-size;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 8px;
    align-items: center;
  }

  /* The tank and the temperatures beside it. */
  .tank {
    display: grid;
    grid-template-columns: 4.6em minmax(0, 1fr);
    padding-bottom: 0.6em;
  }
  .tank.straight {
    padding-right: 0.8em;
  }
  .drawing,
  .labels {
    position: relative;
  }
  .labels {
    --label-height: 2.45em;
  }
  .label {
    position: absolute;
    /* The gap to the sensor marker's line. */
    right: 5px;
    margin-top: -0.6em;
    text-align: right;
    line-height: 1.15em;
    white-space: nowrap;
  }
  button.label {
    text-align: right;
  }
  .label b {
    display: block;
    font-weight: 500;
  }
  .label span {
    display: block;
    font-size: 0.9em;
    color: var(--secondary-text-color);
  }
  .coil-temperature {
    position: absolute;
    font-size: 0.9em;
    line-height: 1;
    color: var(--secondary-text-color);
    white-space: nowrap;
  }
  .flow-temperature {
    transform: translateY(-100%);
  }
  /* Read by screen readers, not shown. */
  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* The drawing. */
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .pipe,
  .flow,
  .heater path,
  .marker path,
  .wave {
    fill: none;
  }
  .outer {
    fill: var(--secondary-background-color);
    stroke: var(--divider-color);
    stroke-width: 2;
  }
  .hollow-inside {
    fill: var(--card-background-color, #fff);
    stroke: var(--divider-color);
    stroke-width: 2;
  }
  .heater path {
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* The outer ends of the coil's pipes are cut straight, and its glow and light edge end flush with them. */
  .heater.coil path {
    stroke-linecap: butt;
  }
  .box rect {
    fill: var(--secondary-background-color);
    stroke: var(--secondary-text-color);
    stroke-width: 2;
  }
  .heater .box path {
    stroke: var(--secondary-text-color);
    stroke-width: 3;
  }
  .marker path {
    stroke: var(--primary-text-color);
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .marker circle {
    stroke: var(--primary-text-color);
    stroke-width: 2.5;
  }
  .marker .measured {
    fill: var(--card-background-color, #fff);
  }
  .marker .hollow {
    fill: none;
  }

  /* Motion: dashes along the pipes and the coil, and the warmth in the water. */
  .flow {
    stroke: #fff;
    stroke-opacity: 0.65;
    stroke-width: 4;
    stroke-linecap: round;
    stroke-dasharray: 3 9;
    animation: dash 1.1s linear infinite;
  }
  .heater .run {
    stroke-opacity: 0.85;
    stroke-dasharray: 5 7;
    animation: dash 1.6s linear infinite;
  }
  .heater .run.slow {
    stroke-opacity: 0.6;
    animation-duration: 3.2s;
  }
  @keyframes dash {
    to {
      stroke-dashoffset: -24;
    }
  }
  .glow {
    animation: glow 2.5s ease-in-out infinite;
  }
  @keyframes glow {
    50% {
      opacity: 0.55;
    }
  }
  .wave {
    stroke: #fff;
    stroke-width: 2.5;
    stroke-linecap: round;
    opacity: 0;
    animation: wave 3.6s linear infinite;
  }
  @keyframes wave {
    0% {
      opacity: 0;
      transform: translateY(0);
    }
    30% {
      opacity: 0.85;
    }
    100% {
      opacity: 0;
      transform: translateY(var(--rise));
    }
  }
  .patch {
    transform-box: fill-box;
    transform-origin: center;
    opacity: 0;
    animation: patch 5s ease-out infinite;
  }
  @keyframes patch {
    0% {
      opacity: 0;
      transform: translateY(0) scale(0.5);
    }
    25% {
      opacity: 0.62;
    }
    100% {
      opacity: 0;
      transform: translateY(var(--rise)) scale(1.5);
    }
  }
  .aura {
    opacity: 0.25;
    animation: aura 4s ease-in-out infinite;
  }
  @keyframes aura {
    50% {
      opacity: 0.7;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .flow,
    .heater .run,
    .glow,
    .aura {
      animation: none;
    }
    .aura {
      opacity: 0.4;
    }
    .wave,
    .patch {
      display: none;
    }
  }

  /* The figures and status texts. */
  .row {
    align-items: start;
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    column-gap: 8px;
    margin-bottom: 12px;
  }
  .row ha-icon {
    --mdc-icon-size: 22px;
    display: flex;
    height: 22px;
    color: var(--secondary-text-color);
  }
  .row .content {
    display: block;
    min-width: 0;
  }
  .row b {
    display: block;
    font-weight: 500;
    font-size: 18px;
    line-height: 22px;
  }
  .row .content > span {
    display: block;
    color: var(--secondary-text-color);
  }
  .row .content > span.range {
    white-space: nowrap;
  }
  .row.minutes ha-icon {
    margin-top: 7px;
  }
  .row .content > span.big {
    color: var(--primary-text-color);
    font-size: 34px;
    line-height: 1.05;
    font-weight: 500;
    white-space: nowrap;
  }
  .big small {
    font-size: 16px;
    font-weight: 400;
  }
  .row .content > span.big.warning {
    color: var(--hwt-warning);
  }
  .row .content > span.big.alarm {
    color: var(--hwt-alarm);
  }
  .statuses {
    min-height: 5.4em;
  }
  .row.status {
    align-items: center;
    margin-bottom: 4px;
    color: var(--secondary-text-color);
  }
  .row.status ha-icon {
    --mdc-icon-size: 18px;
    height: 18px;
    justify-content: center;
  }
  .reason {
    color: var(--secondary-text-color);
  }

  /* The bar. */
  .use {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--divider-color);
  }
  .title {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    column-gap: 8px;
  }
  .since {
    color: var(--secondary-text-color);
  }
  .bar {
    display: flex;
    height: 22px;
    margin: 6px 0;
    overflow: hidden;
    background: var(--secondary-background-color);
    border: 1px solid var(--hwt-bar-border);
    border-radius: 6px;
  }
  /* Sets neighbouring parts of the bar apart, also in nearly the same colour, without changing their widths. */
  .segment + .segment {
    box-shadow: inset 2px 0 0 var(--card-background-color, #fff);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    font-size: 13px;
    color: var(--secondary-text-color);
  }
  .legend > div {
    white-space: nowrap;
  }
  .legend i {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 6px;
    border-radius: 2px;
  }

  @container (max-width: 340px) {
    .body {
      font-size: 13px;
      gap: 4px;
    }
    .row .content > span.big {
      font-size: 28px;
    }
    .row {
      grid-template-columns: 18px minmax(0, 1fr);
      column-gap: 5px;
    }
    .row ha-icon {
      --mdc-icon-size: 18px;
    }
    .row b {
      font-size: 16px;
    }
  }

  /*
   * The compact layout fills the height that the grid gives it: the tank beside the minutes, and above them on a
   * narrow card.
   */
  .card.small {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    min-height: 150px;
    padding: 6px 4px;
  }
  .compact {
    display: flex;
    flex: 1;
    min-height: 0;
    justify-content: center;
    gap: clamp(8px, 6cqi, 16px);
    align-items: center;
  }
  .compact .drawing {
    flex: 1 1 0;
    align-self: stretch;
    min-width: 0;
    min-height: 0;
  }
  .compact:not(.without-data) .drawing {
    flex: 0 1 auto;
    height: 100%;
    aspect-ratio: var(--shape);
  }
  .compact svg {
    position: absolute;
    inset: 0;
    height: 100%;
  }
  .compact .row {
    display: block;
    flex: 0 0 auto;
    width: auto;
    margin: 0;
    text-align: center;
  }
  .compact .row .content > span.big {
    font-size: 28px;
  }
  .compact .reason {
    flex: 1 1 0;
    min-width: 0;
  }
  .small .sample-note {
    margin-top: 2px;
    line-height: 1.2;
  }

  /* The content width of 3 columns is at most 109 px and of 6 columns at least 146 px. */
  @container (max-width: 125px) {
    .compact {
      flex-direction: column;
      gap: 4px;
      text-align: center;
    }
    .compact .drawing,
    .compact:not(.without-data) .drawing {
      flex: 1 1 0;
      align-self: stretch;
      height: auto;
      aspect-ratio: auto;
    }
    .compact .row {
      font-size: 11px;
    }
    .compact .row .content > span.big {
      font-size: 21px;
    }
    .compact .big small {
      font-size: 12px;
    }
    .compact .reason {
      flex: 0 0 auto;
      font-size: 12px;
      line-height: 1.2;
    }
    .small .sample-note {
      text-align: center;
      font-size: 11px;
    }
  }
`;
