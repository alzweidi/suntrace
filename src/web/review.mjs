import { $, esc, icon, options, statusLabel, demo, request } from './common.mjs'
const checkNames = {
  identity: 'Site identity',
  meter: 'Meter boundary',
  location: 'Location',
  capacity: 'Capacity',
  certificates: 'Certificate lag',
  curtailment: 'Dispatch limits',
  maintenance: 'Maintenance',
  price: 'Price terms',
}
const drafts = new Map()
const dateText = (t) =>
  new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
const revisions = (rows) =>
  rows.length
    ? rows
        .map(
          (r) => `<details>
 <summary>${statusLabel[r.status]} · ${dateText(r.updated)} · #${r.revision}</summary>
 <p>${esc(r.reviewer || 'Local reviewer')} · ${r.checks.length ? esc(r.checks.map((k) => checkNames[k]).join(', ')) : 'No checks recorded'}</p>
 ${[
   ['Explanation', r.explanation],
   ['Evidence', r.evidence],
   ['Next check', r.nextCheck],
 ]
   .map(([k, v]) => (v ? `<p><strong>${k}</strong><br>${esc(v)}</p>` : ''))
   .join('')}</details>`,
        )
        .join('')
    : '<p>No revisions yet.</p>'
async function review(site, root, refresh) {
  const key = site.key,
    url = '/reviews/' + encodeURIComponent(key)
  root.innerHTML = '<p>Loading review history…</p>'
  let rows
  try {
    rows = await request(url)
  } catch {
    root.innerHTML =
      '<p>Review history is unavailable. Your records have not changed.</p><button class="btn">Try again</button>'
    root.querySelector('button').onclick = () => review(site, root, refresh)
    return
  }
  if (!root.isConnected) return
  let item = drafts.get(key) ?? rows[0] ?? { checks: [], revision: 0, status: 'investigating' }
  root.innerHTML = `<div class="callout">${icon('lock-keyhole')}<div>${demo ? 'Demo reviews last until this page reloads.' : 'Private notes stay on this Mac. Saving adds a revision and preserves earlier decisions.'}</div></div>
 <form id="review-form">
   <div class="review-start"><label>Review status<select id="review-status" name="status">${options(Object.entries(statusLabel), item.status)}</select></label>
   <label>Reviewer <span>(optional)</span><input type="text" name="reviewer" maxlength="100" value="${esc(item.reviewer)}"></label></div>
   <fieldset><legend>Checks completed</legend>
    <div class="checks-grid">${Object.entries(checkNames)
      .filter(([v]) => v !== 'certificates' || site.market === 'UK')
      .map(
        ([v, label]) =>
          `<label><input type="checkbox" value="${v}" name="checks" ${item.checks.includes(v) ? 'checked' : ''}>${label}</label>`,
      )
      .join('')}</div>
   </fieldset>
   <label>Explanation<textarea rows="3" name="explanation" id="explanation" placeholder="What supports or challenges the finding?" maxlength="4000">${esc(item.explanation)}</textarea></label>
   <label>Evidence source<input id="evidence" type="text" name="evidence" maxlength="2000" placeholder="Document, meter reference or date" value="${esc(item.evidence)}"></label>
   <label>Next check<input name="nextCheck" type="text" maxlength="1000" value="${esc(item.nextCheck)}"></label>
   <p class="footnote">Closing removes this site from the active queue. You can reopen it from the closed list.</p>
   <div id="form-alert" role="alert"></div>
   <div class="row"><button class="primary" id="save-review">Save review</button><span id="draft-status" role="status">${drafts.has(key) ? 'Draft restored' : ''}</span></div>
 </form><h3>History</h3><div id="history">${revisions(rows)}</div>`
  const form = root.querySelector('form')
  const status = root.querySelector('#draft-status')
  const alert = root.querySelector('#form-alert')
  const collect = () => {
    const fields = new FormData(form)
    return {
      ...Object.fromEntries(fields),
      checks: fields.getAll('checks'),
      revision: item.revision,
    }
  }
  form.oninput = () => {
    drafts.set(key, collect())
    status.textContent = 'Unsaved draft in this tab'
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const payload = collect()
    if (payload.status === 'closed' && !payload.explanation.trim()) {
      alert.textContent = 'Explain why you’re closing this review.'
      form.elements.explanation.focus()
      return
    }
    const button = form.querySelector('#save-review')
    button.disabled = true
    alert.textContent = ''
    form.inert = true
    try {
      const saved = await request(url, payload)
      drafts.delete(key)
      refresh(saved)
      root.innerHTML = `<div id="saved-review" role="status" class="callout">${icon('circle-check-big')}<div>Saved revision ${saved.revision} · ${statusLabel[saved.status]}</div></div>
     <h3>History</h3><div id="history">${revisions([saved, ...rows])}</div><button class="btn">Update review</button>`
      root.querySelector('button').onclick = () => review(site, root, refresh)
      $('dialog').scrollTop = 0
      root.querySelector('button').focus({ preventScroll: true })
    } catch (error) {
      alert.textContent = error.status
        ? error.message
        : 'Save failed. Your draft is still in this tab. Check the local server and try again.'
      if (error.status === 409) {
        const latest = await request(url).catch(() => null)
        if (latest?.length) {
          const use = document.createElement('button')
          use.type = 'button'
          use.className = 'link'
          use.textContent = 'Use my draft after reviewing the latest entry'
          alert.append(document.createElement('br'), use)
          root.querySelector('#history').innerHTML = revisions(latest)
          root.querySelector('#history details').open = true
          use.onclick = () => {
            rows = latest
            item = latest[0]
            drafts.set(key, collect())
            alert.textContent = 'Your draft is ready to save as a new revision.'
          }
        }
      }
    } finally {
      form.inert = false
      button.disabled = false
    }
  }
}
export { review }
