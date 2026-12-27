import { template } from './helpers.js'

export default template(/* html */ `
  <nav id="tabs" role="tablist" aria-label="Settings">
    <button type="button" role="tab" data-tab="backgrounds">Background</button>
    <button type="button" role="tab" data-tab="themes">Theme</button>
    <button type="button" role="tab" data-tab="options">Options</button>
  </nav>

  <section id="backgrounds" role="tabpanel" aria-label="Background">
    <h4>Mats</h4>
    <div class="mats"></div>
    <h4>Photos</h4>
    <div class="photos"></div>
  </section>
  <section id="themes" role="tabpanel" aria-label="Theme"></section>
  <section id="options" role="tabpanel" aria-label="Options"></section>
`)
