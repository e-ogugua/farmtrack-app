const app = document.getElementById("app");

function detail(row) {
  if (row.kind === "eggs") return `${row.eggs} eggs`;
  if (row.kind === "feed") return `${row.feedKg} kg feed`;
  if (row.kind === "mortality") return `${row.deaths} deaths`;
  if (row.kind === "growth") return `${row.averageKg} kg average`;
  if (row.kind === "medication") return row.product;
  if (row.kind === "expense" || row.kind === "sale") return `${row.currency || "NGN"} ${row.amount}`;
  if (row.kind === "inventory") return `${row.item} × ${row.quantity}`;
  if (row.kind === "movement") return `${row.movement} ${row.birdsMoved}`;
  return row.kind;
}

async function api(path, options) {
  const response = await fetch(path, { credentials: "same-origin", ...options });
  const type = response.headers.get("content-type") || "";
  const body = type.includes("json") ? await response.json() : await response.text();
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body;
}

function loginView(message) {
  app.innerHTML = `
    <form id="login">
      <h2>Sign in</h2>
      <p>Use a demonstration account from the pilot onboarding note. The password is not stored in this page.</p>
      <label>Email <input name="email" type="email" required></label>
      <label>Password <input name="password" type="password" required></label>
      <button>Sign in</button>
      <p id="error">${message || ""}</p>
    </form>`;
  document.getElementById("login").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    try {
      await api("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: data.get("email"), password: data.get("password") }) });
      await dashboard();
    } catch (error) {
      loginView(error.message);
    }
  });
}

async function dashboard() {
  const me = await api("/api/me");
  const flockData = await api("/api/flocks");
  const recordData = await api("/api/records");
  const parties = await api("/api/parties");
  const summary = recordData.summary;
  const flockOptions = flockData.flocks.map((flock) => `<option value="${flock.id}">${flock.name} · ${flock.birdType} · ${flock.birds} birds</option>`).join("");
  const movement = Object.entries(summary.cashMovementByCurrency || {}).map(([currency, amount]) => `${currency} ${amount}`).join(" · ") || "NGN 0";
  app.innerHTML = `
    <section>
      <p>${me.name} · ${me.role} · ${me.farm.name}</p>
      <p>Synthetic farm: ${me.farm.synthetic ? "yes" : "no"}</p>
      <button id="logout" type="button">Sign out</button>
      <a href="/api/export.csv">Download CSV</a>
    </section>
    <section class="grid">
      <div class="card">Eggs<br><strong>${summary.eggs}</strong></div>
      <div class="card">Deaths<br><strong>${summary.deaths}</strong></div>
      <div class="card">Feed kg<br><strong>${summary.feedKg}</strong></div>
      <div class="card">Bird-days<br><strong>${summary.birdDays}</strong></div>
      <div class="card">Eggs / bird-day<br><strong>${summary.eggsPerBirdDay}</strong></div>
      <div class="card">Sales (NGN)<br><strong>${summary.sales}</strong></div>
      <div class="card">Expenses (NGN)<br><strong>${summary.expenses}</strong></div>
      <div class="card">Cash movement<br><strong>${movement}</strong></div>
    </section>
    <form id="record">
      <h2>Add a record</h2>
      <label>Type
        <select name="kind">
          <option value="eggs">Egg collection</option>
          <option value="feed">Feed</option>
          <option value="mortality">Mortality</option>
          <option value="growth">Broiler weight</option>
          <option value="medication">Medication</option>
          <option value="movement">Flock movement</option>
          <option value="expense">Expense</option>
          <option value="sale">Sale</option>
          <option value="inventory">Inventory</option>
        </select>
      </label>
      <label>Date <input name="date" type="date" required></label>
      <label>Flock <select name="flockId">${flockOptions}</select></label>
      <label>Eggs <input name="eggs" type="number" step="1" min="0"></label>
      <label>Deaths <input name="deaths" type="number" step="1" min="0"></label>
      <label>Feed kg <input name="feedKg" type="number" step="0.1" min="0"></label>
      <label>Average kg <input name="averageKg" type="number" step="0.01" min="0"></label>
      <label>Medication <input name="product"></label>
      <label>Movement
        <select name="movement">
          <option value="addition">Addition</option>
          <option value="transfer_in">Transfer in</option>
          <option value="transfer_out">Transfer out</option>
          <option value="sale">Sale</option>
          <option value="removal">Removal</option>
        </select>
      </label>
      <label>Birds moved <input name="birdsMoved" type="number" step="1" min="1"></label>
      <label>Amount <input name="amount" type="number" step="0.01" min="0"></label>
      <label>Currency
        <select name="currency">
          <option value="NGN">NGN</option>
          <option value="USD">USD</option>
          <option value="GBP">GBP</option>
          <option value="EUR">EUR</option>
        </select>
      </label>
      <label>Inventory item <input name="item"></label>
      <label>Quantity <input name="quantity" type="number" step="1" min="0"></label>
      <button>Save record</button>
      <p id="record-error"></p>
    </form>
    <section>
      <h2>Suppliers and customers</h2>
      <ul>${parties.parties.map((party) => `<li>${party.kind}: ${party.name}</li>`).join("")}</ul>
    </section>
    <section>
      <h2>Saved records</h2>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Detail</th></tr></thead>
      <tbody>${recordData.records.map((row) => `<tr><td>${row.date}</td><td>${row.kind}</td><td>${detail(row)}</td></tr>`).join("")}</tbody></table></div>
    </section>`;
  document.getElementById("logout").onclick = async () => {
    await api("/api/logout", { method: "POST" });
    loginView("");
  };
  document.getElementById("record").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target).entries());
    const payload = {
      kind: data.kind,
      date: data.date,
      flockId: Number(data.flockId),
      eggs: data.eggs === "" ? undefined : Number(data.eggs),
      deaths: data.deaths === "" ? undefined : Number(data.deaths),
      feedKg: data.feedKg === "" ? undefined : Number(data.feedKg),
      averageKg: data.averageKg === "" ? undefined : Number(data.averageKg),
      product: data.product,
      movement: data.movement,
      birdsMoved: data.birdsMoved === "" ? undefined : Number(data.birdsMoved),
      amount: data.amount === "" ? undefined : Number(data.amount),
      currency: data.currency,
      item: data.item,
      quantity: data.quantity === "" ? undefined : Number(data.quantity),
    };
    try {
      await api("/api/records", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      await dashboard();
    } catch (error) {
      document.getElementById("record-error").textContent = error.message;
    }
  });
}

api("/api/me").then(dashboard).catch(() => loginView(""));
