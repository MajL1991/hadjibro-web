const STORAGE_KEY = "hadjibro.sales.v1";
const MAX_QUANTITY = 999999;
const MAX_PRICE = 99999999999999;

function validPrice(price) {
  return Number.isSafeInteger(price) && price >= 0 && price <= MAX_PRICE;
}

function validLine(line) {
  return line && typeof line.id === "string" && typeof line.productId === "string"
    && typeof line.name === "string" && Number.isInteger(line.tier) && line.tier >= 0 && line.tier < 3
    && validPrice(line.unitPrice) && Number.isInteger(line.quantity)
    && line.quantity >= 1 && line.quantity <= MAX_QUANTITY;
}

function cleanName(name) {
  return name.replace(/\s+/g, " ").trim();
}

function identity() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value =>
    value.toString(16).padStart(8, "0")).join("");
}

export function load() {
  const value = localStorage.getItem(STORAGE_KEY);
  if (value === null) return { products: [], cart: [], customer: "", receipts: [] };
  return validateState(JSON.parse(value));
}

function validateState(state) {
  const validProduct = product => product && typeof product.id === "string" && typeof product.name === "string"
    && Array.isArray(product.prices) && product.prices.length === 3 && product.prices.every(validPrice);
  const validReceipt = receipt => receipt && typeof receipt.id === "string" && typeof receipt.customer === "string"
    && Number.isFinite(new Date(receipt.createdAt).getTime()) && Array.isArray(receipt.lines)
    && receipt.lines.length > 0 && receipt.lines.every(validLine);
  if (!state || !Array.isArray(state.products) || !state.products.every(validProduct)
      || !Array.isArray(state.cart) || !state.cart.every(validLine) || typeof state.customer !== "string"
      || !Array.isArray(state.receipts) || !state.receipts.every(validReceipt)) {
    throw new Error("Invalid HadjiBro data");
  }
  return state;
}

const BACKUP_FORMAT = "hadjibro-backup";
const BACKUP_VERSION = 1;

export function createBackup(state, date) {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: date.toISOString(),
    data: state,
  });
}

export function readBackup(contents) {
  const envelope = JSON.parse(contents.replace(/^\uFEFF/, ""));
  if (!envelope || envelope.format !== BACKUP_FORMAT || envelope.version !== BACKUP_VERSION
      || typeof envelope.exportedAt !== "string" || !Number.isFinite(Date.parse(envelope.exportedAt))) {
    throw new Error("Unknown backup format");
  }
  const data = validateState(envelope.data);
  const lists = [data.products, data.cart, data.receipts, ...data.receipts.map(receipt => receipt.lines)];
  if (lists.some(list => list.some(item => !item.id) || new Set(list.map(item => item.id)).size !== list.length)) {
    throw new Error("Duplicate or missing backup IDs");
  }
  return { data, exportedAt: envelope.exportedAt };
}

export function save(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function priceValue(text) {
  const value = text.trim().replace(",", ".");
  if (!/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/.test(value)) return null;
  const [integer, decimals = ""] = value.split(".");
  return Number(integer) * 100 + Number(decimals.padEnd(2, "0"));
}

export function money(cents) {
  const amount = BigInt(cents);
  const whole = (amount / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const fraction = amount % 100n;
  if (fraction === 0n) return whole;
  return whole + "," + fraction.toString().padStart(2, "0").replace(/0$/, "");
}

function subtotal(line) {
  return BigInt(line.unitPrice) * BigInt(line.quantity);
}

export function total(lines) {
  return lines.reduce((amount, line) => amount + subtotal(line), 0n);
}

export function receiptMessage(lines) {
  const rows = lines.map(line =>
    cleanName(line.name) + " — " + line.quantity + " × " + money(line.unitPrice) + " = " + money(subtotal(line)));
  return [...rows, "Итого — " + money(total(lines))].join("\n");
}

export function saveProduct(state, id, name, prices) {
  const normalized = cleanName(name);
  if (!normalized || normalized.length > 120 || prices.length !== 3 || !prices.every(validPrice)) {
    throw new RangeError("Invalid product");
  }
  const product = { id: id ?? identity(), name: normalized, prices: [...prices] };
  if (id === null) return { ...state, products: [...state.products, product] };
  if (!state.products.some(item => item.id === id)) throw new Error("Unknown product");
  return { ...state, products: state.products.map(item => item.id === id ? product : item) };
}

function pricedProduct(state, productId, tier) {
  const product = state.products.find(item => item.id === productId);
  if (!product || !Number.isInteger(tier) || tier < 0 || tier >= 3) {
    throw new Error("Unknown product or price");
  }
  return { productId, tier, name: product.name, unitPrice: product.prices[tier] };
}

function checkQuantity(quantity, minimum) {
  if (!Number.isInteger(quantity) || quantity < minimum || quantity > MAX_QUANTITY) {
    throw new RangeError("Invalid quantity");
  }
}

function matchingLine(lines, added, excluded = null) {
  return lines.find(line => line.id !== excluded && line.productId === added.productId
    && line.name === added.name && line.tier === added.tier && line.unitPrice === added.unitPrice
    && line.quantity + added.quantity <= MAX_QUANTITY);
}

export function addLine(state, productId, tier, quantity) {
  checkQuantity(quantity, 1);
  const added = { ...pricedProduct(state, productId, tier), quantity };
  const match = matchingLine(state.cart, added);
  const cart = match
    ? state.cart.map(line => line === match ? { ...line, quantity: line.quantity + quantity } : line)
    : [...state.cart, { ...added, id: identity() }];
  return { ...state, cart };
}

export function changeLine(state, id, { quantity, tier }) {
  const line = state.cart.find(item => item.id === id);
  if (!line) throw new Error("Unknown cart line");
  const units = quantity ?? line.quantity;
  checkQuantity(units, 0);
  if (units === 0) return { ...state, cart: state.cart.filter(item => item !== line) };
  const change = tier === undefined
    ? { ...line, quantity: units }
    : { ...line, ...pricedProduct(state, line.productId, tier), quantity: units };
  const match = tier === undefined ? null : matchingLine(state.cart, change, id);
  const cart = match
    ? state.cart.filter(item => item !== line)
      .map(item => item === match ? { ...item, quantity: item.quantity + units } : item)
    : state.cart.map(item => item === line ? change : item);
  return { ...state, cart };
}

export function saveReceipt(state) {
  if (!state.cart.length) throw new Error("Cart is empty");
  const receipt = {
    id: identity(),
    createdAt: Date.now(),
    customer: cleanName(state.customer),
    lines: state.cart.map(line => ({ ...line })),
  };
  return { ...state, cart: [], customer: "", receipts: [receipt, ...state.receipts] };
}

export function updateReceipt(state, id, lines) {
  const receipt = state.receipts.find(item => item.id === id);
  if (!receipt || !lines.length) throw new Error("Receipt must have a line");
  const originals = new Map(receipt.lines.map(line => [line.id, line]));
  const updated = lines.map(changes => {
    let snapshot;
    if (changes.id) {
      snapshot = originals.get(changes.id);
      if (!snapshot) throw new Error("Unknown receipt line");
      originals.delete(changes.id);
    } else {
      const source = changes.productId
        ? pricedProduct(state, changes.productId, changes.tier)
        : { productId: "", tier: 0 };
      snapshot = { ...source, id: identity() };
    }
    const name = cleanName(changes.name);
    const line = { ...snapshot, name, quantity: changes.quantity, unitPrice: changes.unitPrice };
    if (!name || name.length > 120 || !validLine(line)) throw new RangeError("Invalid receipt line");
    return line;
  });
  return { ...state, receipts: state.receipts.map(item => item === receipt ? { ...receipt, lines: updated } : item) };
}

export function removeReceipt(state, id) {
  return { ...state, receipts: state.receipts.filter(receipt => receipt.id !== id) };
}
