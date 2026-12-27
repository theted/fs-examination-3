import { template } from './helpers.js'

export default template(/* html */ `
  <section class="score-elem">
    <p class="stat">
      <span class="value" id="score"></span>
      <span class="label">pairs left</span>
    </p>
    <p class="stat">
      <span class="value" id="fails"></span>
      <span class="label">misses</span>
    </p>
    <p class="stat">
      <span class="value" id="accur"></span>
      <span class="label">accuracy</span>
    </p>
    <button class="button new-game" type="button">New game</button>
  </section>
  <div class="board">
    <section class="tiles" aria-label="Tiles"></section>
  </div>
`)
