const $ = (id) => document.getElementById(id);
let items = [];
let editingId = null;
let passcode = "";
try { passcode = localStorage.getItem("passcode") || ""; } catch (e) {}

function remember(value) {
  passcode = value;
  try { localStorage.setItem("passcode", value); } catch (e) {}
}

function setStatus(text) { $("status").textContent = text; }

// Sent as plain text on purpose: Apps Script cannot answer CORS preflight requests.
async function api(action, data = {}) {
  const url = String(API_URL).trim();
  if (!url.startsWith("https://script.google.com/") || !url.endsWith("/exec")) {
    throw new Error("config.js has the wrong URL. It currently says: " + url);
  }
  const res = await fetch(url, {
    method: "POST",
    body: JSON.stringify({ action, passcode, ...data }),
  });
  const text = await res.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch (e) {
    throw new Error("Google sent a web page instead of data (code " + res.status +
      "). Check that the deployment access is set to Anyone.");
  }
  if (!result.ok) throw new Error(result.error);
  return result;
}

async function unlock() {
  setStatus("Loading...");
  try {
    items = (await api("list")).items;
    $("login").hidden = true;
    $("app").hidden = false;
    render();
    setStatus("");
  } catch (err) {
    setStatus("Error: " + err.message);
  }
}

// Shrinks the picture before upload so saving stays quick.
async function readImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

function render() {
  const q = $("search").value.toLowerCase();
  const list = $("list");
  list.replaceChildren();

  const shown = items.filter((i) =>
    [i.name, i.url, i.category, i.remarks].join(" ").toLowerCase().includes(q)
  );

  for (const item of [...shown].reverse()) {
    const li = document.createElement("li");
    const add = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      li.appendChild(el);
      return el;
    };

    add("strong", item.name);
    add("br", "");
    // Only real web addresses become clickable.
    if (/^https?:\/\//i.test(item.url)) {
      const a = add("a", item.url);
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    } else {
      add("span", item.url);
    }
    if (item.remarks) add("p", item.remarks);
    const fileId = (item.image || "").match(/\/d\/([\w-]+)/);
    if (fileId) {
      const a = add("a", "");
      a.href = item.image;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      const img = document.createElement("img");
      img.src = "https://drive.google.com/thumbnail?id=" + fileId[1] + "&sz=w600";
      img.alt = "Image for " + item.name;
      a.appendChild(img);
    }
    add("small", [item.category, item.date].filter(Boolean).join(" · "));
    add("br", "");

    const edit = add("button", "Edit");
    edit.className = "secondary";
    edit.onclick = () => startEdit(item);
    const del = add("button", "Delete");
    del.className = "secondary";
    del.onclick = () => remove(item);

    list.appendChild(li);
  }

  if (!shown.length) {
    const li = document.createElement("li");
    li.textContent = "Nothing here yet.";
    list.appendChild(li);
  }

  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))];
  $("categories").replaceChildren(...categories.map((c) => new Option(c)));
}

function startEdit(item) {
  editingId = item.id;
  for (const field of ["name", "url", "category", "remarks"]) $(field).value = item[field];
  $("formTitle").textContent = "Edit item";
  $("cancelBtn").hidden = false;
  $("name").focus();
}

function resetForm() {
  editingId = null;
  $("itemForm").reset();
  $("formTitle").textContent = "Add new item";
  $("cancelBtn").hidden = true;
}

async function remove(item) {
  if (!confirm(`Delete "${item.name}"?`)) return;
  setStatus("Deleting...");
  try {
    items = (await api("delete", { id: item.id })).items;
    if (editingId === item.id) resetForm();
    render();
    setStatus("Deleted.");
  } catch (err) {
    setStatus("Error: " + err.message);
  }
}

$("loginForm").onsubmit = (e) => {
  e.preventDefault();
  remember($("passcode").value);
  unlock();
};

$("itemForm").onsubmit = async (e) => {
  e.preventDefault();
  const item = {};
  for (const field of ["name", "url", "category", "remarks"]) item[field] = $(field).value.trim();

  $("saveBtn").disabled = true;
  setStatus("Saving...");
  try {
    const file = $("image").files[0];
    if (file) item.imageData = await readImage(file);
    items = (await api(editingId ? "update" : "add", { id: editingId, item })).items;
    resetForm();
    render();
    setStatus("Saved to Google Sheet.");
  } catch (err) {
    setStatus("Error: " + err.message);
  } finally {
    $("saveBtn").disabled = false;
  }
};

$("cancelBtn").onclick = resetForm;
$("search").oninput = render;
$("lockBtn").onclick = () => {
  remember("");
  location.reload();
};

if (passcode) unlock();
