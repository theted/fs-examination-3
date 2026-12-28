import { template } from './helpers.js'

export default template(/* html */ `
  <div class="table">
    <svg class="board" role="group" aria-label="The table with the seven pieces">
      <defs>
        <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M0 0H1M0 0V1"/>
        </pattern>
      </defs>
      <rect class="grid" fill="url(#grid)"/>
      <path class="figure"/>
      <g class="pieces"></g>
    </svg>
  </div>
  <div class="side">
  <p class="status" role="status"></p>
  <div class="actions">
    <button class="button primary" name="next" type="button">Next figure</button>
    <button class="button" name="leave" type="button"></button>
    <button class="button primary" name="turn" type="button">Turn</button>
    <button class="button" name="flip" type="button">Flip</button>
    <button class="button" name="hint" type="button">Hint</button>
    <button class="button" name="restart" type="button">Start over</button>
  </div>
  <div class="figures" role="group" aria-label="Figures"></div>
  </div>
`)
