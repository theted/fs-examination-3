import { template } from './helpers.js'

export default template(/* html */ `
  <section>
    <p class="lead">A desk in your browser. Pick an app from the ruler, and open as many of each as you like.</p>

    <dl>
      <dt>Move a sheet</dt>
      <dd>Drag it by its colored strip.</dd>
      <dt>Snap it</dt>
      <dd>Drag it to an edge or corner of the screen.</dd>
      <dt>Resize it</dt>
      <dd>Pull the folded corner.</dd>
      <dt>Tuck it away</dt>
      <dd>It waits behind the ruler until you click its tab.</dd>
      <dt>Switch sheets</dt>
      <dd>Hold <kbd>Ctrl</kbd> and press the key below <kbd>Esc</kbd>.</dd>
      <dt>Measure anything</dt>
      <dd>Take out the clear ruler, and pull at its ends.</dd>
      <dt>Without a mouse</dt>
      <dd><kbd>Tab</kbd> to the strip, then use the arrow keys.</dd>
    </dl>

    <p class="credit">Built for the course <a href="https://coursepress.lnu.se/kurs/klientbaserad-webbprogrammering/" target="_blank" rel="noopener noreferrer">client-based web programming</a> at Linnaeus University. &copy; <a href="https://theted.github.io" target="_blank" rel="noopener noreferrer">Fredrik Sundberg</a> 2019.</p>
  </section>
`)
