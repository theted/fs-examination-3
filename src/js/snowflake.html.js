import { template } from './helpers.js'

export default template(/* html */ `
  <div class="desk">
    <svg class="folded" viewBox="-14 -106 78 112" role="img" aria-label="Folded paper. Draw around a piece to cut it out, or use the Random cut button.">
      <defs><clipPath id="wedge"><path class="outline"/></clipPath></defs>
      <path class="outline whole"/>
      <g class="paper" clip-path="url(#wedge)"></g>
      <path class="outline fold-line"/>
      <polyline class="knife"/>
    </svg>
    <div class="result" role="img" aria-label="The unfolded snowflake"></div>
  </div>
  <p class="how">Draw around a piece of the folded paper to cut it out.</p>
  <div class="actions">
    <button class="button primary" name="cut" type="button">Random cut</button>
    <button class="button" name="undo" type="button">Undo cut</button>
    <button class="button" name="new" type="button">New paper</button>
    <button class="button" name="leave" type="button">Leave on the mat</button>
    <button class="button" name="take-down" type="button">Clear snowflakes</button>
    <button class="button" name="save" type="button">Save as SVG</button>
  </div>
  <p class="status" role="status"></p>
`)
