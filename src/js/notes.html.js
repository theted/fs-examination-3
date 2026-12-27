import { template } from './helpers.js'

export default template(/* html */ `
  <div class="notes-content">
    <section id="notes-list"></section>
    <section id="notes-edit">
      <div class="heading">
        <input name="title" placeholder="Title" aria-label="Title">
        <button class="bin" name="delete" type="button" aria-label="Delete note" title="Delete note">
          <app-icon img="bin"></app-icon>
        </button>
      </div>
      <textarea name="note" placeholder="Write something" aria-label="Note"></textarea>
    </section>
    <section id="notes-controls">
      <button class="pile" name="pile" type="button"></button>
      <span class="status" role="status"></span>
      <button class="button" name="undo" type="button">Undo</button>
      <button class="button" name="empty" type="button">Delete for good</button>
      <button class="button" name="close" type="button">All notes</button>
      <button class="button primary" name="save" type="button">Save</button>
      <button class="button primary" name="new" type="button">New note</button>
    </section>
  </div>
`)
