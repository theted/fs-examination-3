import { template } from './helpers.js'

export default template(/* html */ `
  <div class="sheet" tabindex="-1">
    <header class="header">
      <div class="icon">
        <app-icon></app-icon>
      </div>
      <div class="title" tabindex="0" role="group" aria-roledescription="title bar" aria-description="Arrow keys move, Shift and arrows resize, Enter fills the mat">
        <h3></h3>
      </div>
      <button class="hole tuck" type="button" aria-label="Tuck away" title="Tuck away">
        <app-icon img="tuck"></app-icon>
      </button>
      <button class="hole fill" type="button" aria-label="Fill the mat" title="Fill the mat">
        <app-icon img="fill"></app-icon>
      </button>
      <button class="hole close" type="button" aria-label="Close window" title="Close">
        <app-icon img="close"></app-icon>
      </button>
    </header>
    <p class="hint" aria-hidden="true">Arrow keys move, Shift and arrows resize, Enter fills the mat</p>
    <div class="content"></div>
  </div>
  <div class="edge right" data-resize="x"></div>
  <div class="edge bottom" data-resize="y"></div>
  <div class="fold" data-resize="xy"></div>
`)
