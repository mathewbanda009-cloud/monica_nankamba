function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

module.exports = function renderGuide({ projectName, studentName, studentNumber, apiBaseUrl }) {
  const base = escapeHtml(apiBaseUrl);
  const example = escapeHtml(JSON.stringify({
    title: 'Broken classroom light',
    category: 'Electrical',
    description: 'The light in fictional classroom B12 does not switch on.',
    status: 'Pending',
  }, null, 2));
  const updatedExample = escapeHtml(JSON.stringify({
    title: 'Classroom light repaired',
    category: 'Electrical',
    description: 'The light in fictional classroom B12 has been replaced.',
    status: 'Completed',
  }, null, 2));
  const routes = [
    ['GET', '/', 'This API guide', '200 HTML'],
    ['GET', '/health', 'Check the server and database', '200 JSON; 503 if database unavailable'],
    ['GET', '/api/records', 'List records in ID order', '200 array (or [])'],
    ['GET', '/api/records/:id', 'Read one record', '200 record'],
    ['POST', '/api/records', 'Create a record', '201 saved record with generated id'],
    ['PUT', '/api/records/:id', 'Replace all four editable fields', '200 updated record, same id'],
    ['DELETE', '/api/records/:id', 'Delete a record', '200 {"message":"Record deleted."}'],
  ].map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(projectName)} — API guide</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;color:#20382e;background:#f0f5f2;margin:0}
main{max-width:980px;margin:32px auto;padding:28px;background:white;border:1px solid #d6e2da;border-radius:16px}
h1,h2{line-height:1.25}h1{color:#14533c}a{color:#16563f;text-underline-offset:.2em}table{border-collapse:collapse;width:100%;font-size:.92rem}
td,th{padding:10px;text-align:left;border:1px solid #d6e2da}th{background:#edf4ef}
pre{overflow:auto;background:#163d2e;color:#f0f8f2;padding:18px;border-radius:8px}
code{font-family:Consolas,monospace}.table-wrap{overflow-x:auto}.meta{color:#4c6356}a:focus-visible{outline:3px solid #94600e;outline-offset:4px}
@media(max-width:600px){main{margin:0;padding:18px;border-radius:0}}
</style></head>
<body><main>
<p class="meta">Mulungushi University · ICT251 · Activity 7</p>
<h1>${escapeHtml(projectName)} API</h1>
<p><strong>Student name:</strong> ${escapeHtml(studentName)}</p>
<p><strong>Student number:</strong> ${escapeHtml(studentNumber)}</p>
<p>An independent backend for recording campus maintenance issues such as broken lights, leaking taps and damaged furniture. All demonstration records are fictional and are stored in SQLite.</p>
<p><strong>API base URL:</strong> <a href="${base}/">${base}</a></p>
<p><a href="${base}/health">Check health</a> · <a href="${base}/api/records">Read all records</a></p>
<h2>Routes</h2><div class="table-wrap"><table>
<thead><tr><th>Method</th><th>Route</th><th>Purpose</th><th>Successful response</th></tr></thead>
<tbody>${routes}</tbody></table></div>
<h2>Input fields</h2>
<p>POST and PUT require a JSON object with all four fields below and the header <code>Content-Type: application/json</code>. Values must be strings; surrounding whitespace is trimmed.</p>
<ul><li><code>title</code>: 3–80 characters.</li><li><code>category</code>: 2–40 characters; free text.</li>
<li><code>description</code>: 5–300 characters.</li><li><code>status</code>: exactly <code>Pending</code>, <code>In progress</code>, or <code>Completed</code>.</li></ul>
<p>Suggested maintenance categories: Electrical, Plumbing and Furniture.</p>
<p><code>id</code> is a database-generated positive whole number. Do not send it; supplied IDs are ignored. PUT replaces all four fields and never creates a missing record.</p>
<h2>Valid POST body</h2><pre><code>${example}</code></pre>
<h2>Valid PUT body</h2><pre><code>${updatedExample}</code></pre>
<p>POST this body to <code>/api/records</code>, then use the returned <code>id</code> for GET, PUT and DELETE at <code>/api/records/:id</code>.</p>
<h2>Errors and testing</h2>
<p>Errors are JSON objects with a <code>message</code> field. <strong>400</strong>: invalid input, invalid ID or malformed JSON. <strong>404</strong>: missing record or route. <strong>500</strong>: unexpected server error. <strong>503</strong>: database unavailable during a health check.</p>
<p>Use Postman, an HTTP file client, or programmed HTTP requests for POST, PUT and DELETE. GET links work in a browser. An idle hosted service may need time to start; wait and retry the health check.</p>
</main></body></html>`;
};
