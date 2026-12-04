import { load, save, saveProduct, addLine, changeLine, saveReceipt, updateReceipt, removeReceipt, priceValue, money, total, receiptMessage, createBackup, readBackup } from "./model.js";

const sections = {
  catalog: "Каталог",
  cart: "Корзина",
  editor: "Редактор",
  receipts: "Чеки",
};
const app = document.querySelector("#app");
const main = document.querySelector("#view");
const title = document.querySelector("#title");
const headerAction = document.querySelector("#header-action");
const searchBox = document.querySelector("#search-box");
const search = document.querySelector("#search");
const products = document.querySelector("#products");
const cart = document.querySelector("#cart-content");
const editor = document.querySelector("#editor-content");
const receipts = document.querySelector("#receipts-content");
const cartSearch = document.querySelector("#cart-search");
const editorSearch = document.querySelector("#editor-search");
const receiptSearch = document.querySelector("#receipt-search");
const cartSearchBox = document.querySelector("#cart-search-box");
const editorSearchBox = document.querySelector("#editor-search-box");
const receiptSearchBox = document.querySelector("#receipt-search-box");
const toast = document.querySelector("#toast");
const backupPanel = document.querySelector("#backup-panel");
const backupFile = document.querySelector("#backup-file");
const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });

let state;
try {
  state = load();
} catch (error) {
  console.error("HadjiBro data could not be opened", error);
  main.replaceChildren();
  const message = document.createElement("p");
  message.className = "card error";
  message.textContent = "Не удалось открыть данные HadjiBro.";
  const restore = document.createElement("button");
  restore.type = "button";
  restore.className = "button primary recovery-action";
  restore.textContent = "Восстановить из файла";
  restore.addEventListener("click", () => backupFile.click());
  title.textContent = "Восстановление";
  app.querySelector(".dock").hidden = true;
  main.append(message, restore);
}

let tab = "catalog";
let expandedProduct = null;
let selectedTier = null;
let catalogQuantity = "1";
let editingProduct = undefined;
let openReceipt = null;
let editingReceipt = null;
let toastTimer;

const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;",
})[char]);

function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function commit(operation) {
  try {
    const next = operation(state);
    save(next);
    state = next;
    return true;
  } catch (error) {
    console.error("HadjiBro data could not be saved", error);
    notify("Не удалось сохранить изменения");
    return false;
  }
}

function empty(heading, description, action = "") {
  return `<div class="card empty stack"><h2>${heading}</h2><p class="muted">${description}</p>${action}</div>`;
}

function action(label, data, className = "") {
  return `<button class="button ${className}" type="button" ${data}>${label}</button>`;
}

function whatsapp(lines) {
  const url = `https://wa.me/?text=${encodeURIComponent(receiptMessage(lines))}`;
  return `<a class="button primary" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Отправить в WhatsApp</a>`;
}

function normalized(value) {
  return value.trim().toLocaleLowerCase("ru-RU").replace(/ё/g, "е");
}

function matchesQuery(query, ...parts) {
  const text = normalized(parts.join(" "));
  return normalized(query).split(/\s+/).every(word => text.includes(word));
}

function editablePrice(price) {
  return money(price).replace(/ /g, "");
}

function switchTab(next) {
  tab = next;
  for (const name of Object.keys(sections)) {
    document.getElementById(name).hidden = name !== tab;
  }
  for (const button of app.querySelectorAll(".dock [data-tab]")) {
    const current = button.dataset.tab === tab;
    button.classList.toggle("is-active", current);
    if (current) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  title.textContent = sections[tab];
  render();
  window.scrollTo(0, 0);
}

function render() {
  headerAction.hidden = tab !== "editor";
  if (tab === "catalog") renderCatalog();
  if (tab === "cart") renderCart();
  if (tab === "editor") renderEditor();
  if (tab === "receipts") renderReceipts();
}

function renderCatalog() {
  searchBox.hidden = state.products.length === 0;
  if (!state.products.length) {
    products.innerHTML = empty("Каталог пуст", "Добавь первый товар и укажи три цены.",
      action("Добавить товар", 'data-action="edit-product"', "primary"));
    return;
  }
  const matches = state.products.filter(product => matchesQuery(search.value, product.name));
  products.innerHTML = matches.map(product => {
    const id = escapeHTML(product.id);
    const name = escapeHTML(product.name);
    const expanded = expandedProduct === product.id;
    return `
      <article class="card stack">
        <div class="row">
          <h2 class="grow">${name}</h2>
          ${action(expanded ? "−" : "+", `data-action="toggle-product" data-id="${id}" aria-label="Цена и количество · ${name}" aria-expanded="${expanded}"`, "ghost icon-button")}
        </div>
        ${expanded ? `
          <form class="stack" data-form="add-to-cart" data-id="${id}">
            <div class="price-options" role="group" aria-label="Варианты цены">
              ${product.prices.map((price, tier) => `
                <button type="button" class="price-choice${selectedTier === tier ? " is-active" : ""}" data-action="select-tier" data-tier="${tier}" aria-pressed="${selectedTier === tier}">
                  <span>Цена ${tier + 1}</span><strong class="amount">${money(price)}</strong>
                </button>`).join("")}
            </div>
            <div class="purchase">
              <label class="field">Количество<input name="quantity" inputmode="numeric" type="text" value="${escapeHTML(catalogQuantity)}" autocomplete="off" enterkeyhint="done" required></label>
              <button type="submit" class="button primary" ${selectedTier === null ? "disabled" : ""}>В корзину</button>
            </div>
          </form>` : ""}
      </article>`;
  }).join("") || empty("Товары не найдены", "Попробуй другое название.");
}

function renderCart() {
  cartSearchBox.hidden = state.cart.length === 0;
  if (!state.cart.length) {
    cart.innerHTML = empty("Корзина пуста", "Выбери товар, цену и количество в каталоге.",
      action("Открыть каталог", 'data-tab="catalog"', "primary"));
    return;
  }
  const filtered = state.cart.filter(line => matchesQuery(cartSearch.value, line.name));
  const cards = filtered.map(line => {
    const id = escapeHTML(line.id);
    const product = state.products.find(item => item.id === line.productId);
    const price = money(line.unitPrice);
    return `<article class="card stack">
      <div class="row">
        <h2 class="grow">${escapeHTML(line.name)}</h2>
        <strong class="amount">${money(BigInt(line.unitPrice) * BigInt(line.quantity))}</strong>
      </div>
      <div class="row cart-controls">
        ${product ? `<select class="grow" data-action="cart-tier" data-id="${id}" aria-label="Цена ${escapeHTML(line.name)}">
          ${product.prices.map((amount, tier) => `<option value="${tier}" ${tier === line.tier ? "selected" : ""}>Цена ${tier + 1} · ${tier === line.tier ? price : money(amount)}</option>`).join("")}
        </select>` : `<span class="grow">${price}</span>`}
        <div class="quantity-control">
          ${action("−", `data-action="step" data-id="${id}" data-delta="-1" aria-label="Уменьшить количество · ${escapeHTML(line.name)}"`, "ghost")}
          <input type="text" inputmode="numeric" value="${line.quantity}" data-action="cart-quantity" data-id="${id}" aria-label="Количество · ${escapeHTML(line.name)}">
          ${action("+", `data-action="step" data-id="${id}" data-delta="1" aria-label="Увеличить количество · ${escapeHTML(line.name)}" ${line.quantity >= 999999 ? "disabled" : ""}`, "ghost")}
        </div>
      </div>
    </article>`;
  }).join("");
  cart.innerHTML = (cards || empty("Товары не найдены", "Попробуй другое название.")) + `
    <label class="card field">Имя клиента<input type="text" id="customer" autocomplete="off" maxlength="120" placeholder="Имя или название магазина" value="${escapeHTML(state.customer)}"></label>
    <div class="card row summary"><strong class="grow">Итого</strong><strong class="amount">${money(total(state.cart))}</strong></div>
    ${action("Сохранить чек", 'data-action="save-receipt"')}
    ${whatsapp(state.cart)}`;
}

function renderEditor() {
  const editing = editingProduct !== undefined;
  editorSearchBox.hidden = editing || state.products.length === 0;
  backupPanel.hidden = editing;
  headerAction.textContent = editing ? "К списку" : "+ Товар";
  headerAction.dataset.action = editing ? "close-editor" : "edit-product";
  if (!editing) {
    const filtered = state.products.filter(product => matchesQuery(editorSearch.value, product.name));
    editor.innerHTML = filtered.map(product => `<article class="card stack">
      <div class="row"><h2 class="grow">${escapeHTML(product.name)}</h2>
      ${action("Изменить", `data-action="edit-product" data-id="${escapeHTML(product.id)}"`, "ghost")}</div>
      <div class="muted amount">${product.prices.map(price => money(price)).join(" · ")}</div>
    </article>`).join("") || (state.products.length
      ? empty("Товары не найдены", "Попробуй другое название.")
      : empty("Пока нет товаров", "Нажми «+ Товар», чтобы добавить первый."));
    return;
  }
  const product = state.products.find(item => item.id === editingProduct);
  editor.innerHTML = `<form class="stack" data-form="product">
    <div class="card stack">
      <label class="field">Название<input name="name" type="text" required maxlength="120" value="${escapeHTML(product?.name ?? "")}"></label>
      ${[0, 1, 2].map(tier => `<label class="field">Цена ${tier + 1}<input name="price-${tier}" type="text" inputmode="decimal" required autocomplete="off"
      value="${product ? editablePrice(product.prices[tier]) : ""}"></label>`).join("")}
    </div>
    <button type="submit" class="button primary">Сохранить</button>
  </form>`;
}

function renderReceiptLine(line, preventRemoval = false) {
  const id = escapeHTML(line.id ?? "");
  const name = escapeHTML(line.name);
  const newLine = line.id ? "" : ` data-product-id="${escapeHTML(line.productId ?? "")}" data-tier="${line.tier ?? 0}"`;
  return `<fieldset class="card stack receipt-line" data-line="${id}"${newLine}>
    <div class="row">
      <strong class="grow">${name || "Новая позиция"}</strong>
      ${action("Убрать", `data-action="remove-receipt-line" aria-label="Убрать позицию · ${name || "Новая позиция"}" ${preventRemoval ? "disabled" : ""}`, "ghost")}
    </div>
    <label class="field">Название<input data-field="name" value="${name}" maxlength="120" required></label>
    <div class="purchase">
      <label class="field">Количество<input data-field="quantity" inputmode="numeric" value="${line.quantity}" required></label>
      <label class="field">Цена за единицу<input data-field="price" inputmode="decimal" value="${line.unitPrice === null ? "" : editablePrice(line.unitPrice)}" required></label>
    </div>
  </fieldset>`;
}

function renderReceiptForm(receipt) {
  return `<form class="stack" data-form="receipt" data-id="${escapeHTML(receipt.id)}">
    <div><h2>Изменить чек</h2>${receipt.customer ? `<p class="muted">${escapeHTML(receipt.customer)}</p>` : ""}</div>
    ${action("Добавить товар", 'data-action="receipt-draft-toggle" aria-expanded="false" aria-controls="receipt-product-picker"')}
    <section class="card stack" id="receipt-product-picker" aria-label="Добавление товара" hidden></section>
    <div class="stack" data-receipt-lines>
      ${receipt.lines.map(line => renderReceiptLine(line, receipt.lines.length === 1)).join("")}
    </div>
    <div class="stack" data-receipt-save-actions>
      <button type="submit" class="button primary">Сохранить изменения</button>
      ${action("Отмена", 'data-action="cancel-receipt"', "ghost")}
    </div>
  </form>`;
}

function setReceiptPickerOpen(form, open) {
  const picker = form.querySelector("#receipt-product-picker");
  const toggle = form.querySelector('[data-action="receipt-draft-toggle"]');
  toggle.textContent = open ? "Закрыть выбор" : "Добавить товар";
  toggle.setAttribute("aria-expanded", open);
  picker.hidden = !open;
  form.querySelector("[data-receipt-save-actions]").hidden = open;
  if (open) showReceiptProductSearch(picker);
  else picker.replaceChildren();
}

function showReceiptProductSearch(picker) {
  picker.innerHTML = `
    <label class="field">Товар из каталога<input type="search" data-receipt-picker-search placeholder="Поиск по названию" enterkeyhint="search" autocomplete="off"></label>
    <div class="stack receipt-picker-list" data-receipt-picker-results></div>
    ${action("Ввести вручную", 'data-action="receipt-draft-manual"', "ghost")}`;
  renderReceiptPickerResults(picker, "");
}

function renderReceiptPickerResults(picker, query) {
  const matches = state.products.filter(product => matchesQuery(query, product.name));
  picker.querySelector("[data-receipt-picker-results]").innerHTML = matches.map(product =>
    action(escapeHTML(product.name), `data-action="receipt-draft-product" data-id="${escapeHTML(product.id)}"`, "ghost")
  ).join("") || `<p class="muted">${state.products.length ? "Товары не найдены." : "Каталог пуст."}</p>`;
}

function showReceiptProductPrice(picker, product) {
  picker.innerHTML = `
    <div class="row"><strong class="grow">${escapeHTML(product.name)}</strong>
      ${action("К выбору", 'data-action="receipt-draft-search"', "ghost")}
    </div>
    <div class="price-options" role="group" aria-label="Варианты цены">
      ${product.prices.map((price, tier) => `
        <button type="button" class="price-choice" data-action="receipt-draft-price" data-tier="${tier}" aria-pressed="false">
          <span>Цена ${tier + 1}</span><strong class="amount">${money(price)}</strong>
        </button>`).join("")}
    </div>
    <div class="purchase">
      <label class="field">Количество<input data-receipt-picker-quantity type="text" value="1" inputmode="numeric" enterkeyhint="done"></label>
      ${action("В чек", `data-action="receipt-draft-add" data-id="${escapeHTML(product.id)}" disabled`, "primary")}
    </div>`;
}

function appendReceiptDraftLine(form, line, focusName = false) {
  setReceiptPickerOpen(form, false);
  const lines = form.querySelector("[data-receipt-lines]");
  lines.insertAdjacentHTML("beforeend", renderReceiptLine(line));
  for (const remove of lines.querySelectorAll('[data-action="remove-receipt-line"]')) {
    remove.disabled = false;
  }
  const added = lines.lastElementChild;
  if (focusName) added.querySelector('[data-field="name"]').focus();
  added.scrollIntoView({ block: "nearest" });
}

function handleReceiptDraftAction(type, button) {
  const form = button.form;
  const picker = form.querySelector("#receipt-product-picker");
  if (type === "receipt-draft-toggle") {
    setReceiptPickerOpen(form, picker.hidden);
  } else if (type === "receipt-draft-search") {
    showReceiptProductSearch(picker);
  } else if (type === "receipt-draft-product") {
    const product = state.products.find(item => item.id === button.dataset.id);
    if (product) showReceiptProductPrice(picker, product);
  } else if (type === "receipt-draft-price") {
    for (const choice of picker.querySelectorAll("[data-tier]")) {
      const selected = choice === button;
      choice.classList.toggle("is-active", selected);
      choice.setAttribute("aria-pressed", selected);
    }
    const add = picker.querySelector('[data-action="receipt-draft-add"]');
    add.dataset.tier = button.dataset.tier;
    add.disabled = false;
  } else if (type === "receipt-draft-add") {
    const product = state.products.find(item => item.id === button.dataset.id);
    const tier = Number(button.dataset.tier);
    const field = picker.querySelector("[data-receipt-picker-quantity]");
    const quantity = quantityValue(field.value);
    if (quantity === null) {
      field.setCustomValidity("Введи количество от 1 до 999 999.");
      field.reportValidity();
      return;
    }
    if (product && tier in product.prices) {
      appendReceiptDraftLine(form, {
        productId: product.id, name: product.name, unitPrice: product.prices[tier], tier, quantity,
      });
    }
  } else if (type === "receipt-draft-manual") {
    appendReceiptDraftLine(form, { name: "", unitPrice: null, quantity: 1 }, true);
  }
}

function renderReceipts() {
  const editing = state.receipts.find(receipt => receipt.id === editingReceipt);
  receiptSearchBox.hidden = Boolean(editing) || state.receipts.length === 0;
  if (editing) {
    if (receipts.querySelector('form[data-form="receipt"]')?.dataset.id !== editing.id) {
      receipts.innerHTML = renderReceiptForm(editing);
    }
    return;
  }
  const filtered = state.receipts.filter(receipt => {
    const amount = money(total(receipt.lines));
    return matchesQuery(receiptSearch.value, receipt.customer, amount, amount.replace(/ /g, ""),
      dateFormat.format(new Date(receipt.createdAt)), ...receipt.lines.map(line => line.name));
  });
  receipts.innerHTML = filtered.map(receipt => {
    const id = escapeHTML(receipt.id);
    const selected = openReceipt === receipt.id;
    return `<article class="stack">
      <button type="button" class="card row receipt-button${selected ? " is-active" : ""}" data-action="open-receipt" data-id="${id}" aria-expanded="${selected}">
        <span class="grow"><strong>${escapeHTML(receipt.customer || "Без имени")}</strong>
          <span class="muted receipt-date">${escapeHTML(dateFormat.format(new Date(receipt.createdAt)))}</span>
        </span><strong class="amount">${money(total(receipt.lines))}</strong>
      </button>
      ${selected ? `<div class="paper stack"><h2>Чек для магазина</h2>
        ${receipt.customer ? `<strong>${escapeHTML(receipt.customer)}</strong>` : ""}
        <p class="receipt-text">${escapeHTML(receiptMessage(receipt.lines))}</p>
      </div>
      ${whatsapp(receipt.lines)}
      <div class="receipt-actions">
        ${action("Изменить чек", `data-action="edit-receipt" data-id="${id}"`)}
        ${action("Удалить чек", `data-action="delete-receipt" data-id="${id}"`, "danger")}
      </div>` : ""}
    </article>`;
  }).join("") || (state.receipts.length
    ? empty("Чеки не найдены", "Попробуй другое имя или название товара.")
    : empty("Сохранённых чеков пока нет", "Нажми «Сохранить чек» в корзине."));
}

function saveReceiptChanges(form) {
  const lines = [];
  for (const row of form.querySelectorAll("[data-line]")) {
    const name = row.querySelector('[data-field="name"]');
    const count = row.querySelector('[data-field="quantity"]');
    const price = row.querySelector('[data-field="price"]');
    const quantity = quantityValue(count.value);
    const unitPrice = priceValue(price.value);
    const invalid = !name.value.trim() ? [name, "Введи название товара."]
      : quantity === null ? [count, "Введи количество от 1 до 999 999."]
      : unitPrice === null ? [price, "Введи цену с точностью до двух знаков после запятой."]
      : null;
    if (invalid) {
      invalid[0].setCustomValidity(invalid[1]);
      invalid[0].reportValidity();
      return;
    }
    const line = { name: name.value, quantity, unitPrice };
    if (row.dataset.line) {
      line.id = row.dataset.line;
    } else if (row.dataset.productId) {
      line.productId = row.dataset.productId;
      line.tier = Number(row.dataset.tier);
    }
    lines.push(line);
  }
  if (commit(current => updateReceipt(current, form.dataset.id, lines))) {
    editingReceipt = null;
    renderReceipts();
    notify("Чек обновлён");
  }
}

function handleReceiptAction(type, id, button) {
  if (type === "open-receipt") {
    openReceipt = openReceipt === id ? null : id;
  } else if (type === "edit-receipt") {
    editingReceipt = id;
    renderReceipts();
    window.scrollTo(0, 0);
    return;
  } else if (type === "cancel-receipt") {
    editingReceipt = null;
  } else if (type === "remove-receipt-line") {
    const form = button.form;
    const lines = form.querySelectorAll("[data-line]");
    if (lines.length > 1) {
      button.closest("[data-line]").remove();
      if (lines.length === 2) form.querySelector('[data-action="remove-receipt-line"]').disabled = true;
    }
    return;
  } else if (type === "delete-receipt") {
    const receipt = state.receipts.find(item => item.id === id);
    if (!receipt) return;
    const summary = [receipt.customer, money(total(receipt.lines))].filter(Boolean).join(" · ");
    if (!window.confirm(`Удалить чек «${summary}»?`)) return;
    if (!commit(current => removeReceipt(current, id))) return;
    if (openReceipt === id) openReceipt = null;
    notify("Чек удалён");
  }
  renderReceipts();
}

function quantityValue(text, allowZero = false) {
  if (!/^[0-9]{1,6}$/.test(text)) return null;
  const value = Number(text);
  return value >= (allowZero ? 0 : 1) ? value : null;
}

async function downloadBackup() {
  try {
    const now = new Date();
    const stamp = part => String(part).padStart(2, "0");
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(stamp).join("-");
    const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(stamp).join("-");
    const filename = `HadjiBro-${date}_${time}.json`;
    const file = new File([createBackup(state, now)], filename, { type: "application/json" });
    if (typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    notify("Не удалось создать резервную копию");
  }
}

async function restoreBackup() {
  const file = backupFile.files[0];
  backupFile.value = "";
  if (!file) return;

  backupFile.disabled = true;
  try {
    let backup;
    try {
      backup = readBackup(await file.text());
    } catch (error) {
      notify("Не удалось прочитать файл копии HadjiBro");
      return;
    }
    const { data, exportedAt } = backup;
    const date = dateFormat.format(new Date(exportedAt));
    const summary = `Копия от ${date}\nТоваров: ${data.products.length}. Чеков: ${data.receipts.length}. Позиций в корзине: ${data.cart.length}.`;
    if (!window.confirm(`${summary}\n\nЗаменить текущие данные этой копией?`)) return;

    const recovering = !state;
    if (!commit(() => data)) return;
    if (recovering) {
      window.location.reload();
      return;
    }
    for (const field of [search, cartSearch, editorSearch, receiptSearch]) field.value = "";
    expandedProduct = null;
    selectedTier = null;
    catalogQuantity = "1";
    editingProduct = undefined;
    openReceipt = null;
    editingReceipt = null;
    renderEditor();
    notify("Данные восстановлены");
  } finally {
    backupFile.disabled = false;
  }
}

backupFile.addEventListener("change", restoreBackup);

if (state) {
  search.addEventListener("input", renderCatalog);
  cartSearch.addEventListener("input", renderCart);
  editorSearch.addEventListener("input", renderEditor);
  receiptSearch.addEventListener("input", renderReceipts);
  app.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const { tab: next, action: type, id, tier, delta } = button.dataset;
    if (next) {
      switchTab(next);
      return;
    }

    if (type === "toggle-product") {
      expandedProduct = expandedProduct === id ? null : id;
      selectedTier = null;
      catalogQuantity = "1";
      renderCatalog();
      if (expandedProduct) {
        products.querySelector('form[data-form="add-to-cart"]')?.scrollIntoView({block: "nearest"});
      }
    } else if (type === "select-tier") {
      selectedTier = Number(tier);
      const form = button.form;
      for (const choice of form.querySelectorAll("[data-tier]")) {
        const selected = choice === button;
        choice.classList.toggle("is-active", selected);
        choice.setAttribute("aria-pressed", selected);
      }
      form.querySelector('button[type="submit"]').disabled = false;
    } else if (type === "edit-product" || type === "close-editor") {
      editingProduct = type === "close-editor" ? undefined : (id ?? null);
      switchTab("editor");
    } else if (type === "step") {
      const line = state.cart.find(item => item.id === id);
      if (line && commit(current => changeLine(current, id, { quantity: line.quantity + Number(delta) }))) renderCart();
    } else if (type === "save-receipt") {
      if (commit(saveReceipt)) {
        openReceipt = state.receipts[0].id;
        editingReceipt = null;
        receiptSearch.value = "";
        switchTab("receipts");
        notify("Чек сохранён");
      }
    } else if (type === "export-backup") {
      downloadBackup();
    } else if (type === "import-backup") {
      backupFile.click();
    } else if (type?.startsWith("receipt-draft-")) {
      handleReceiptDraftAction(type, button);
    } else if (["open-receipt", "edit-receipt", "cancel-receipt", "remove-receipt-line", "delete-receipt"].includes(type)) {
      handleReceiptAction(type, id, button);
    }
  });

  app.addEventListener("input", event => {
    const field = event.target;
    if (field.matches("[data-receipt-picker-search]")) {
      renderReceiptPickerResults(field.closest("#receipt-product-picker"), field.value);
    } else if (field.name === "quantity") {
      catalogQuantity = field.value;
      field.setCustomValidity("");
    } else if (field.id === "customer") {
      commit(current => ({ ...current, customer: field.value }));
    } else if (["product", "receipt"].includes(field.form?.dataset.form)) {
      field.setCustomValidity("");
    }
  });

  app.addEventListener("keydown", event => {
    if (event.key !== "Enter" || !event.target.matches("[data-receipt-picker-search], [data-receipt-picker-quantity]")) return;
    event.preventDefault();
    if (event.target.matches("[data-receipt-picker-quantity]")) {
      event.target.form.querySelector('[data-action="receipt-draft-add"]').click();
    }
  });

  app.addEventListener("change", event => {
    const field = event.target;
    if (field.dataset.action === "cart-tier") {
      if (commit(current => changeLine(current, field.dataset.id, { tier: Number(field.value) }))) renderCart();
    } else if (field.dataset.action === "cart-quantity") {
      const number = quantityValue(field.value, true);
      if (number === null) {
        field.setCustomValidity("Введи число от 0 до 999 999.");
        field.reportValidity();
        field.setCustomValidity("");
        return;
      }
      if (commit(current => changeLine(current, field.dataset.id, { quantity: number }))) renderCart();
    }
  });

  app.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    if (form.dataset.form === "add-to-cart") {
      const field = form.elements.namedItem("quantity");
      const count = quantityValue(field.value);
      if (count === null) {
        field.setCustomValidity("Введи количество от 1 до 999 999.");
        field.reportValidity();
        return;
      }
      if (selectedTier !== null && commit(current => addLine(current, form.dataset.id, selectedTier, count))) {
        catalogQuantity = field.value = "1";
        field.blur();
        notify("Добавлено в корзину");
      }
    } else if (form.dataset.form === "receipt") {
      saveReceiptChanges(form);
    } else if (form.dataset.form === "product") {
      const name = form.elements.namedItem("name");
      if (!name.value.trim()) {
        name.setCustomValidity("Введи название товара.");
        name.reportValidity();
        return;
      }
      const prices = [];
      for (let tier = 0; tier < 3; tier++) {
        const field = form.elements.namedItem(`price-${tier}`);
        const price = priceValue(field.value);
        if (price === null) {
          field.setCustomValidity("Введи цену с точностью до двух знаков после запятой.");
          field.reportValidity();
          return;
        }
        prices.push(price);
      }
      if (commit(current => saveProduct(current, editingProduct, name.value, prices))) {
        editingProduct = undefined;
        render();
        notify("Товар сохранён");
      }
    }
  });

  switchTab("catalog");
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(error => console.warn("Offline setup failed", error));
  });
}
