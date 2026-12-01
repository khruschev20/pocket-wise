(() => {
  'use strict';

  const DB_KEY = 'pocketwise_data_v1';
  const VERSION = 1;
  const EXPENSE_CATEGORIES = ['Groceries','Transport','Housing','Utilities','Insurance','Debt payments','Health','Eating out','Shopping','Subscriptions','Entertainment','Personal care','Education','Other'];
  const INCOME_CATEGORIES = ['Salary','Family support','Freelance','Interest','Other'];
  const CATEGORY_ICONS = {Groceries:'▣',Transport:'➜',Housing:'⌂',Utilities:'ϟ',Insurance:'◇','Debt payments':'↘',Health:'✚','Eating out':'♨',Shopping:'▧',Subscriptions:'◉',Entertainment:'♫','Personal care':'✦',Education:'▤',Salary:'↗','Family support':'♡',Freelance:'⌘',Interest:'％',Other:'•'};
  const COLOR_LIST = ['#5c96ff','#39c99a','#f1bd64','#a98bff','#ef8291','#4dc6d5'];
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function monthISO(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`; }
  function makeId() { return (crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
  function defaultData() {
    return {
      version: VERSION,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      settings: { currency: 'ZAR', customExpenseCategories: [], customIncomeCategories: [], supabaseUrl: '', supabaseKey: '' },
      transactions: [], budgets: [], goals: [], debts: [], recurring: []
    };
  }
  function loadData() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      const base = defaultData();
      return {
        ...base, ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
        debts: Array.isArray(parsed.debts) ? parsed.debts : [],
        recurring: Array.isArray(parsed.recurring) ? parsed.recurring : []
      };
    } catch (error) {
      console.error('Could not load Pocketwise data', error);
      return defaultData();
    }
  }
  let db = loadData();
  let currentView = location.hash.replace('#','') || 'dashboard';
  let selectedMonth = monthISO();
  let csvState = null;
  let chartsReady = false;
  let isApplyingHash = false;

  function saveData() {
    db.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
      return true;
    } catch (error) {
      console.error(error);
      toast('Could not save. Your browser storage may be full; export a backup and remove older data if needed.', 'error');
      return false;
    }
  }
  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function money(value, compact = false) {
    const amount = Number(value || 0);
    const currency = db.settings.currency || 'ZAR';
    try {
      return new Intl.NumberFormat('en-ZA', { style:'currency', currency, minimumFractionDigits:2, maximumFractionDigits:2, notation: compact && Math.abs(amount) >= 100000 ? 'compact' : 'standard' }).format(amount);
    } catch { return `R ${amount.toFixed(2)}`; }
  }
  function number(value) { return Number.isFinite(Number(value)) ? Number(value) : 0; }
  function dateLabel(iso, opts = {day:'numeric',month:'short',year:'numeric'}) {
    if (!iso) return '—';
    const [y,m,d] = String(iso).slice(0,10).split('-').map(Number);
    const date = new Date(y, m-1, d);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-ZA', opts).format(date);
  }
  function monthLabel(iso) {
    if (!iso) return 'Selected month';
    const [y,m] = iso.split('-').map(Number);
    return new Intl.DateTimeFormat('en-ZA',{month:'long',year:'numeric'}).format(new Date(y,m-1,1));
  }
  function categoryList(type) {
    const standard = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const custom = type === 'income' ? db.settings.customIncomeCategories : db.settings.customExpenseCategories;
    return [...new Set([...standard, ...(custom || [])])];
  }
  function monthTransactions(month = selectedMonth) { return db.transactions.filter(t => String(t.date || '').slice(0,7) === month); }
  function totals(transactions) {
    return transactions.reduce((acc,t) => { if (t.type === 'income') acc.income += number(t.amount); else acc.expenses += number(t.amount); return acc; }, {income:0,expenses:0});
  }
  function sumCategory(transactions, category, type = 'expense') {
    return transactions.filter(t => t.type === type && t.category === category).reduce((s,t)=>s+number(t.amount),0);
  }
  function sortNewest(items) { return [...items].sort((a,b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || ''))); }
  function toast(message, type = '') {
    const region = $('#toastRegion');
    if (!region) return;
    const item = document.createElement('div');
    item.className = `toast ${type}`;
    item.textContent = message;
    region.appendChild(item);
    setTimeout(() => item.remove(), 4200);
  }
  function emptyState(icon, title, text, action = '') {
    return `<div class="empty-state"><div class="empty-icon">${icon}</div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(text)}</p>${action}</div>`;
  }
  function statCard(label, value, foot, icon, color = 'blue') {
    const glow = color === 'green' ? '#39c99a' : color === 'red' ? '#ff7180' : color === 'amber' ? '#f1bd64' : '#5c96ff';
    return `<div class="stat-card" style="--glow:${glow}"><div class="stat-top"><span>${escapeHTML(label)}</span><span class="stat-icon">${icon}</span></div><div class="stat-value ${color}">${value}</div><div class="stat-foot">${foot}</div></div>`;
  }
  function transactionIcon(category) { return CATEGORY_ICONS[category] || '•'; }
  function renderTransactionRows(items, limit = Infinity) {
    const rows = sortNewest(items).slice(0,limit);
    if (!rows.length) return `<tr><td colspan="5">${emptyState('⇄','No transactions yet','Add an income or expense to start building your financial picture.')}</td></tr>`;
    return rows.map(t => `<tr>
      <td><div class="transaction-label"><span class="category-icon">${transactionIcon(t.category)}</span><div><strong>${escapeHTML(t.description || t.category || 'Transaction')}</strong><small>${escapeHTML(t.category || 'Uncategorised')} · ${escapeHTML(t.account || 'Personal')}</small></div></div></td>
      <td class="muted-cell nowrap">${dateLabel(t.date)}</td><td class="muted-cell">${escapeHTML(t.category || 'Other')}</td>
      <td class="right"><span class="amount ${t.type === 'income' ? 'income' : 'expense'}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</span></td>
      <td><div class="table-actions"><button class="mini-action" data-action="edit-transaction" data-id="${escapeHTML(t.id)}">Edit</button><button class="mini-action" data-action="delete-transaction" data-id="${escapeHTML(t.id)}">Delete</button></div></td>
    </tr>`).join('');
  }
  function categorySpentMarkup(monthTx, monthBudgets) {
    const categories = [...new Set([...monthBudgets.map(b=>b.category), ...monthTx.filter(t=>t.type==='expense').map(t=>t.category)])];
    const list = categories.map(cat => {
      const spent = sumCategory(monthTx,cat);
      const budget = monthBudgets.find(b=>b.category===cat);
      const limit = budget ? number(budget.limit) : 0;
      const pct = limit > 0 ? Math.min(100,spent/limit*100) : (spent > 0 ? 100 : 0);
      const state = limit > 0 && spent > limit ? 'danger' : limit > 0 && pct >= 80 ? 'warning' : '';
      return `<div class="category-row"><div class="category-meta"><span>${escapeHTML(cat)}</span><strong>${money(spent)}${limit ? ` / ${money(limit)}` : ''}</strong></div><div class="progress-track"><div class="progress-fill ${state}" style="width:${pct}%"></div></div></div>`;
    }).sort((a,b)=>0);
    return list.length ? list.slice(0,7).join('') : emptyState('◷','Nothing to chart yet','Your spending by category will appear here after you add transactions.');
  }
  function sixMonthBars() {
    const [year,month] = selectedMonth.split('-').map(Number);
    const entries = [];
    for (let i=5;i>=0;i--) {
      const d = new Date(year, month-1-i, 1);
      const key = monthISO(d);
      const t = totals(monthTransactions(key));
      entries.push({key,label:new Intl.DateTimeFormat('en-ZA',{month:'short'}).format(d),...t});
    }
    const max = Math.max(1,...entries.flatMap(e=>[e.income,e.expenses]));
    return entries.map(e => `<div class="trend-column"><div class="trend-bars"><div class="trend-bar" title="Income: ${money(e.income)}" style="height:${Math.max(2,e.income/max*100)}%"></div><div class="trend-bar expense" title="Expenses: ${money(e.expenses)}" style="height:${Math.max(2,e.expenses/max*100)}%"></div></div><span class="trend-label">${e.label}</span></div>`).join('');
  }
  function dashboardView() {
    const tx = monthTransactions(); const sums = totals(tx); const net = sums.income - sums.expenses;
    const budgets = db.budgets.filter(b=>b.month===selectedMonth);
    const totalBudget = budgets.reduce((s,b)=>s+number(b.limit),0);
    const totalSpent = sums.expenses;
    const goalTotal = db.goals.reduce((s,g)=>s+Math.max(0,number(g.target)-number(g.saved)),0);
    const savingsRate = sums.income > 0 ? Math.round((net/sums.income)*100) : 0;
    const recent = sortNewest(tx).slice(0,5);
    return `
      <div class="section-heading"><div><div class="section-kicker">MONTHLY SNAPSHOT</div><h2>${monthLabel(selectedMonth)}</h2><p>A clear view of what came in, what went out, and what's left.</p></div><button class="btn btn-secondary btn-small" data-action="go-import">⇧ Import statement</button></div>
      <div class="grid stats-grid">
        ${statCard('Total income',money(sums.income),`${tx.filter(t=>t.type==='income').length} income transactions`,'↗','green')}
        ${statCard('Total expenses',money(sums.expenses),`${tx.filter(t=>t.type==='expense').length} expense transactions`,'↘','red')}
        ${statCard('Net cash flow',money(net),net >= 0 ? 'Income minus expenses' : 'You spent more than you earned','◈',net >= 0 ? 'blue':'red')}
        ${statCard('Savings rate',`${savingsRate}%`,sums.income > 0 ? 'Of recorded income remaining' : 'Add income to calculate your rate','◎',savingsRate >= 20 ? 'green':'amber')}
      </div>
      <div class="grid overview-grid">
        <section class="panel"><div class="panel-head"><div><h3>Cash flow</h3><p>Income vs expenses over the last six months</p></div><span class="pill">6 months</span></div><div class="trend-chart">${sixMonthBars()}</div><div class="chart-legend"><span><i class="legend-dot"></i>Income</span><span><i class="legend-dot expense"></i>Expenses</span></div></section>
        <section class="panel"><div class="panel-head"><div><h3>Spending by category</h3><p>Where your money went this month</p></div><a class="text-link" href="#reports" data-view-link="reports">View report →</a></div><div class="category-list">${categorySpentMarkup(tx,budgets)}</div></section>
      </div>
      <section class="panel activity-panel"><div class="panel-head"><div><h3>Recent transactions</h3><p>Your latest activity for this month</p></div><a class="text-link" href="#transactions" data-view-link="transactions">All transactions →</a></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Transaction</th><th>Date</th><th>Category</th><th class="right">Amount</th><th>Actions</th></tr></thead><tbody>${renderTransactionRows(recent)}</tbody></table></div></section>
      <div class="grid overview-grid mt-16"><section class="panel"><div class="panel-head"><div><h3>Monthly budget</h3><p>${money(totalSpent)} spent of ${money(totalBudget)} allocated</p></div><a class="text-link" href="#budgets" data-view-link="budgets">Manage →</a></div>${totalBudget ? `<div class="spend-row"><strong>${Math.round(totalSpent/totalBudget*100)}% used</strong><span>${money(Math.max(0,totalBudget-totalSpent))} remaining</span></div><div class="progress-track" style="height:10px"><div class="progress-fill ${totalSpent>totalBudget?'danger':totalSpent/totalBudget>=.8?'warning':''}" style="width:${Math.min(100,totalSpent/totalBudget*100)}%"></div></div>` : emptyState('◷','No budget set','Create category budgets to see how your spending compares.','<button class="btn btn-secondary btn-small" data-view="budgets">Create a budget</button>')}</section>
      <section class="panel"><div class="panel-head"><div><h3>Savings goals</h3><p>${db.goals.length} active goals · ${money(goalTotal)} left to target</p></div><a class="text-link" href="#goals" data-view-link="goals">View goals →</a></div>${db.goals.length ? db.goals.slice(0,3).map(g=>`<div class="spend-row"><div><strong>${escapeHTML(g.name)}</strong><div class="small-note">${money(g.saved)} of ${money(g.target)}</div></div><span>${Math.min(100,Math.round(number(g.saved)/Math.max(1,number(g.target))*100))}%</span></div><div class="progress-track mb-16"><div class="progress-fill" style="width:${Math.min(100,number(g.saved)/Math.max(1,number(g.target))*100)}%"></div></div>`).join('') : emptyState('◎','No savings goals yet','Give your savings a name and a target to keep yourself motivated.','<button class="btn btn-secondary btn-small" data-view="goals">Create a goal</button>')}</section></div>`;
  }
  function transactionsView() {
    const tx = monthTransactions();
    return `<div class="section-heading"><div><div class="section-kicker">MONEY IN / MONEY OUT</div><h2>Transactions</h2><p>Keep a complete record of your income and everyday spending.</p></div><button class="btn btn-primary btn-small" data-action="add-transaction">＋ Add transaction</button></div>
      <div class="toolbar"><div class="toolbar-left"><input class="field search-field" id="transactionSearch" placeholder="Search descriptions or categories…"><select class="select-field filter-select" id="transactionType"><option value="all">All types</option><option value="income">Income</option><option value="expense">Expenses</option></select><select class="select-field filter-select" id="transactionCategory"><option value="all">All categories</option>${[...categoryList('expense'),...categoryList('income')].map(c=>`<option>${escapeHTML(c)}</option>`).join('')}</select></div><div class="toolbar-right"><button class="btn btn-secondary btn-small" data-action="go-import">⇧ Import CSV</button><button class="btn btn-ghost btn-small" data-action="export-transactions">Export CSV</button></div></div>
      <section class="panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Transaction</th><th>Date</th><th>Category</th><th class="right">Amount</th><th>Actions</th></tr></thead><tbody id="transactionsBody">${renderTransactionRows(tx)}</tbody></table></div><div class="small-note" style="padding:10px 11px">Showing transactions for ${escapeHTML(monthLabel(selectedMonth))}. Change the period in the top bar to view another month.</div></section>`;
  }
  function budgetsView() {
    const budgets = db.budgets.filter(b=>b.month===selectedMonth).sort((a,b)=>a.category.localeCompare(b.category));
    const tx = monthTransactions();
    const total = budgets.reduce((s,b)=>s+number(b.limit),0); const spent = totals(tx).expenses;
    return `<div class="section-heading"><div><div class="section-kicker">PLAN YOUR SPENDING</div><h2>Budget planner</h2><p>Give every category a limit and keep an eye on how much is left.</p></div><button class="btn btn-primary btn-small" data-action="add-budget">＋ Add category budget</button></div>
      <div class="grid stats-grid">${statCard('Allocated',money(total),'Your category limits','◷','blue')}${statCard('Spent',money(spent),'Recorded expenses this month','↘','red')}${statCard('Unallocated',money(Math.max(0,total-spent)),total>=spent?'Remaining within total budget':'Over the total budget','◈',total>=spent?'green':'red')}${statCard('Budget coverage',`${total>0?Math.min(100,Math.round(spent/total*100)):0}%`,'Spending vs total allocations','◎','amber')}</div>
      <div class="grid budget-grid">${budgets.length ? budgets.map(b=>{const actual=sumCategory(tx,b.category);const pct=number(b.limit)>0?actual/number(b.limit)*100:0;const over=actual>number(b.limit);return `<article class="budget-card"><div class="card-top"><div><div class="card-title">${escapeHTML(b.category)}</div><div class="card-subtitle">${escapeHTML(monthLabel(b.month))}</div></div><button class="mini-action" data-action="edit-budget" data-id="${escapeHTML(b.id)}">Edit</button></div><div class="big-number">${money(actual)}</div><div class="card-foot"><span>of ${money(b.limit)}</span><strong class="${over?'negative':pct>=80?'amber':'positive'}">${Math.round(pct)}% used</strong></div><div class="progress-track mt-16"><div class="progress-fill ${over?'danger':pct>=80?'warning':''}" style="width:${Math.min(100,pct)}%"></div></div><div class="card-foot"><span>${over?`${money(actual-number(b.limit))} over limit`:`${money(Math.max(0,number(b.limit)-actual))} left`}</span><button class="text-link" data-action="delete-budget" data-id="${escapeHTML(b.id)}">Remove</button></div></article>`}).join('') : `<div class="panel" style="grid-column:1/-1">${emptyState('◷','No budgets for this month','Create spending limits for categories such as groceries, petrol and insurance.','<button class="btn btn-primary btn-small" data-action="add-budget">＋ Create your first budget</button>')}</div>`}</div>
      <p class="small-note mt-16">Budgets are month-specific. Switch months using the period selector, then add a separate plan for that month.</p>`;
  }
  function goalsView() {
    const totalTarget=db.goals.reduce((s,g)=>s+number(g.target),0), totalSaved=db.goals.reduce((s,g)=>s+number(g.saved),0);
    return `<div class="section-heading"><div><div class="section-kicker">SAVE WITH PURPOSE</div><h2>Savings goals</h2><p>Track the bigger things you're working towards, one contribution at a time.</p></div><button class="btn btn-primary btn-small" data-action="add-goal">＋ New savings goal</button></div>
      <div class="grid stats-grid">${statCard('Total target',money(totalTarget),'Across all your goals','◎','blue')}${statCard('Already saved',money(totalSaved),'Your current goal balances','↗','green')}${statCard('Still needed',money(Math.max(0,totalTarget-totalSaved)),'To reach every target','◈','amber')}${statCard('Goals',String(db.goals.length),'Active savings targets','✦','blue')}</div>
      <div class="grid goal-grid">${db.goals.length?db.goals.map(g=>{const pct=number(g.target)>0?Math.min(100,number(g.saved)/number(g.target)*100):0;return `<article class="goal-card"><div class="card-top"><div><div class="card-title">${escapeHTML(g.name)}</div><div class="card-subtitle">${g.deadline?`Target date: ${dateLabel(g.deadline,{day:'numeric',month:'short',year:'numeric'})}`:'No target date set'}</div></div><span class="pill ${pct>=100?'green':''}">${Math.round(pct)}%</span></div><div class="big-number">${money(g.saved)}</div><div class="card-foot"><span>Saved so far</span><strong>Target ${money(g.target)}</strong></div><div class="goal-progress"><span style="width:${pct}%"></span></div><div class="goal-meta"><span>${money(Math.max(0,number(g.target)-number(g.saved)))} to go</span><span>${pct>=100?'Goal reached':'Keep going'}</span></div><div class="goal-actions"><button class="btn btn-secondary btn-small" data-action="contribute-goal" data-id="${escapeHTML(g.id)}">＋ Add money</button><button class="btn btn-ghost btn-small" data-action="edit-goal" data-id="${escapeHTML(g.id)}">Edit</button></div><div class="card-foot"><span></span><button class="text-link" data-action="delete-goal" data-id="${escapeHTML(g.id)}">Delete goal</button></div></article>`}).join(''):`<div class="panel" style="grid-column:1/-1">${emptyState('◎','Start with a goal','Create an emergency fund, a holiday fund, an apartment deposit or any other savings target.','<button class="btn btn-primary btn-small" data-action="add-goal">＋ Create savings goal</button>')}</div>`}</div>`;
  }
  function debtsView() {
    const balance=db.debts.reduce((s,d)=>s+number(d.balance),0), original=db.debts.reduce((s,d)=>s+number(d.original),0), paid=Math.max(0,original-balance);
    return `<div class="section-heading"><div><div class="section-kicker">TAKE CONTROL OF REPAYMENTS</div><h2>Debt manager</h2><p>Monitor balances, interest rates and monthly repayments in one place.</p></div><button class="btn btn-primary btn-small" data-action="add-debt">＋ Add debt</button></div>
      <div class="grid stats-grid">${statCard('Outstanding debt',money(balance),'Current combined balance','↘','red')}${statCard('Original balances',money(original),'Starting debt amounts','▤','blue')}${statCard('Paid down',money(paid),'Progress against starting balances','↗','green')}${statCard('Debt reduction',`${original>0?Math.min(100,Math.round(paid/original*100)):0}%`,'Of original recorded balances','◎','amber')}</div>
      <div class="grid debt-grid">${db.debts.length?db.debts.map(d=>{const pct=number(d.original)>0?Math.max(0,Math.min(100,(1-number(d.balance)/number(d.original))*100)):0;return `<article class="debt-card"><div class="card-top"><div><div class="card-title">${escapeHTML(d.name)}</div><div class="card-subtitle">${number(d.apr).toFixed(2)}% annual interest</div></div><span class="pill ${number(d.balance)<=0?'green':'amber'}">${number(d.balance)<=0?'Paid off':'Active'}</span></div><div class="debt-balance">${money(d.balance)}</div><div class="card-foot"><span>Outstanding balance</span><span>${money(d.original)} original</span></div><div class="progress-track mt-16"><div class="progress-fill" style="width:${pct}%"></div></div><div class="debt-details"><div><span>Minimum payment</span><strong>${money(d.minPayment)}/mo</strong></div><div><span>Paid down</span><strong>${Math.round(pct)}%</strong></div></div><div class="card-actions"><button class="btn btn-secondary btn-small" data-action="pay-debt" data-id="${escapeHTML(d.id)}" ${number(d.balance)<=0?'disabled':''}>Record payment</button><button class="btn btn-ghost btn-small" data-action="edit-debt" data-id="${escapeHTML(d.id)}">Edit</button></div><div class="card-foot"><span></span><button class="text-link" data-action="delete-debt" data-id="${escapeHTML(d.id)}">Remove</button></div></article>`}).join(''):`<div class="panel" style="grid-column:1/-1">${emptyState('↘','No debts added','Add a credit card, vehicle finance or personal loan to track its remaining balance.','<button class="btn btn-primary btn-small" data-action="add-debt">＋ Add your first debt</button>')}</div>`}</div>
      <p class="small-note mt-16">Recording a repayment also adds it as an expense transaction under “Debt payments”. Interest accrual is not automatically calculated.</p>`;
  }
  function recurringView() {
    const due=db.recurring.filter(r=>r.active!==false && r.nextDate<=todayISO()).length;
    return `<div class="section-heading"><div><div class="section-kicker">AUTOMATE YOUR ROUTINE</div><h2>Recurring items</h2><p>Set up salary, rent, insurance, subscriptions and other regular transactions.</p></div><button class="btn btn-primary btn-small" data-action="add-recurring">＋ Add recurring item</button></div>
      <div class="callout"><strong>${due} item${due===1?' is':'s are'} due.</strong> Recurring items do not post silently. Use “Process due items” to review and create transactions for dates that have arrived.</div>
      <div class="toolbar"><div class="toolbar-left"><span class="muted">${db.recurring.length} recurring rules configured</span></div><div class="toolbar-right"><button class="btn btn-secondary btn-small" data-action="process-recurring" ${due?'':'disabled'}>⟳ Process due items</button></div></div>
      <section class="panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Item</th><th>Type</th><th>Next date</th><th>Frequency</th><th class="right">Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>${db.recurring.length?db.recurring.map(r=>`<tr><td><div class="transaction-label"><span class="category-icon">${transactionIcon(r.category)}</span><div><strong>${escapeHTML(r.description)}</strong><small>${escapeHTML(r.category)}</small></div></div></td><td>${r.type==='income'?'Income':'Expense'}</td><td class="nowrap">${dateLabel(r.nextDate)}</td><td>${escapeHTML(r.frequency)}</td><td class="right amount ${r.type==='income'?'income':'expense'}">${money(r.amount)}</td><td><span class="pill ${r.active===false?'red':'green'}">${r.active===false?'Paused':'Active'}</span></td><td><div class="table-actions"><button class="mini-action" data-action="edit-recurring" data-id="${escapeHTML(r.id)}">Edit</button><button class="mini-action" data-action="toggle-recurring" data-id="${escapeHTML(r.id)}">${r.active===false?'Resume':'Pause'}</button><button class="mini-action" data-action="delete-recurring" data-id="${escapeHTML(r.id)}">Delete</button></div></td></tr>`).join(''):`<tr><td colspan="7">${emptyState('⟳','No recurring items','Create a rule for regular payments or income. They will only be added when you process them.','<button class="btn btn-primary btn-small" data-action="add-recurring">＋ Add recurring item</button>')}</td></tr>`}</tbody></table></div></section>`;
  }
  function reportsView() {
    const tx=monthTransactions(); const sums=totals(tx); const net=sums.income-sums.expenses;
    const cats=[...new Set(tx.filter(t=>t.type==='expense').map(t=>t.category))].map(category=>({category,value:sumCategory(tx,category)})).sort((a,b)=>b.value-a.value);
    const max=Math.max(1,...cats.map(c=>c.value));
    const incomeCats=[...new Set(tx.filter(t=>t.type==='income').map(t=>t.category))].map(category=>({category,value:sumCategory(tx,category,'income')})).sort((a,b)=>b.value-a.value);
    return `<div class="section-heading"><div><div class="section-kicker">UNDERSTAND YOUR HABITS</div><h2>Reports</h2><p>Review your monthly cash flow and category breakdown for ${escapeHTML(monthLabel(selectedMonth))}.</p></div><button class="btn btn-secondary btn-small" data-action="export-report">⇩ Export report CSV</button></div>
      <div class="report-metrics"><div class="report-metric"><span>Income</span><strong class="positive">${money(sums.income)}</strong></div><div class="report-metric"><span>Expenses</span><strong class="negative">${money(sums.expenses)}</strong></div><div class="report-metric"><span>Net</span><strong class="${net>=0?'positive':'negative'}">${money(net)}</strong></div></div>
      <div class="grid overview-grid"><section class="panel"><div class="panel-head"><div><h3>Expense breakdown</h3><p>Largest expense categories first</p></div><span class="pill">${cats.length} categories</span></div>${cats.length?`<div class="bars-list">${cats.map(c=>`<div class="bar-item"><span>${escapeHTML(c.category)}</span><div class="bar-track"><span style="width:${c.value/max*100}%"></span></div><strong>${money(c.value)}</strong></div>`).join('')}</div>`:emptyState('▤','No expenses to report','Once you record expenses, the category breakdown will appear here.')}</section>
      <section class="panel"><div class="panel-head"><div><h3>Income sources</h3><p>Where recorded income came from</p></div></div>${incomeCats.length?`<div class="bars-list">${incomeCats.map(c=>`<div class="bar-item"><span>${escapeHTML(c.category)}</span><div class="bar-track"><span style="width:${c.value/Math.max(1,...incomeCats.map(i=>i.value))*100}%"></span></div><strong>${money(c.value)}</strong></div>`).join('')}</div>`:emptyState('↗','No income recorded','Add salary or other income to see your income sources.')}</section></div>
      <section class="panel activity-panel"><div class="panel-head"><div><h3>Monthly transaction ledger</h3><p>${tx.length} transactions recorded</p></div><button class="btn btn-ghost btn-small" data-action="export-transactions">Export transactions</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Transaction</th><th>Date</th><th>Type</th><th class="right">Amount</th><th>Actions</th></tr></thead><tbody>${renderTransactionRows(tx)}</tbody></table></div></section>`;
  }
  function settingsView() {
    return `<div class="section-heading"><div><div class="section-kicker">MAKE IT YOURS</div><h2>Settings & data</h2><p>Manage local preferences, backups, categories and optional cloud sync.</p></div></div>
      <div class="grid settings-grid">
        <section class="panel settings-panel"><h3>Preferences</h3><p>Choose the currency used for all amounts and manage your custom categories.</p><div class="form-group"><label for="currencySetting">Currency</label><select class="select-field" id="currencySetting"><option value="ZAR" ${db.settings.currency==='ZAR'?'selected':''}>South African rand (ZAR)</option><option value="USD" ${db.settings.currency==='USD'?'selected':''}>US dollar (USD)</option><option value="EUR" ${db.settings.currency==='EUR'?'selected':''}>Euro (EUR)</option><option value="GBP" ${db.settings.currency==='GBP'?'selected':''}>Pound sterling (GBP)</option></select></div>
          <div class="divider"></div><div class="form-group"><label for="newExpenseCategory">Add expense category</label><div class="inline-form"><input class="field" id="newExpenseCategory" placeholder="e.g. Pets"><button class="btn btn-secondary btn-small" data-action="add-category" data-type="expense">Add</button></div></div><div class="form-group mt-16"><label for="newIncomeCategory">Add income category</label><div class="inline-form"><input class="field" id="newIncomeCategory" placeholder="e.g. Side income"><button class="btn btn-secondary btn-small" data-action="add-category" data-type="income">Add</button></div></div>
          <div class="small-note mt-16">Custom categories appear in future transaction forms. Existing records keep their original category.</div></section>
        <section class="panel settings-panel"><h3>Back up your data</h3><p>Your financial data is stored in this browser. Export backups regularly, especially before clearing browser data.</p><div class="settings-actions"><button class="btn btn-primary btn-small" data-action="backup-json">⇩ Download backup</button><label class="btn btn-secondary btn-small" for="restoreFile">⇧ Restore backup</label><input id="restoreFile" type="file" accept="application/json,.json" class="hidden"></div><div class="divider"></div><h3>Export data</h3><p>Download your transactions as a CSV file that opens in Excel or Google Sheets.</p><div class="settings-actions"><button class="btn btn-secondary btn-small" data-action="export-transactions">Export transactions CSV</button><button class="btn btn-secondary btn-small" data-action="export-report">Export month report</button></div><div class="small-note mt-16">A JSON backup includes your transactions, budgets, goals, debts, recurring rules and preferences. It does not include your Supabase connection settings or login session.</div></section>
        <section class="panel settings-panel"><h3>Optional cloud sync</h3><p>Use your own Supabase project to access your budget data across devices. Local storage continues to work when cloud sync is not configured.</p><div class="callout warning"><strong>Before connecting:</strong> create a Supabase project, run the included <code>supabase/schema.sql</code>, and use only your project's URL and publishable/anon key. Never use a service-role key in this website.</div><div class="form-group"><label for="supabaseUrl">Supabase project URL</label><input class="field" id="supabaseUrl" type="url" placeholder="https://your-project.supabase.co" value="${escapeHTML(db.settings.supabaseUrl)}"></div><div class="form-group mt-16"><label for="supabaseKey">Supabase publishable / anon key</label><input class="field" id="supabaseKey" type="password" autocomplete="off" placeholder="sb_publishable_… or legacy anon key" value="${escapeHTML(db.settings.supabaseKey)}"></div><div class="settings-actions"><button class="btn btn-secondary btn-small" data-action="save-supabase-config">Save connection</button><button class="btn btn-ghost btn-small" data-action="clear-supabase-config">Clear</button></div><div class="divider"></div><div class="form-group"><label for="cloudEmail">Email address</label><input class="field" id="cloudEmail" type="email" autocomplete="email" placeholder="you@example.com"></div><div class="form-group mt-16"><label for="cloudPassword">Password</label><input class="field" id="cloudPassword" type="password" autocomplete="current-password" placeholder="At least 8 characters"></div><div class="settings-actions"><button class="btn btn-secondary btn-small" data-action="cloud-signup">Create account</button><button class="btn btn-primary btn-small" data-action="cloud-login">Sign in</button><button class="btn btn-ghost btn-small" data-action="cloud-logout">Sign out</button></div><div class="status-line" id="cloudStatus">${db.settings.supabaseUrl?'Connection details saved. Sign in to use cloud sync.':'Not connected. Your data remains on this device.'}</div><div class="settings-actions"><button class="btn btn-secondary btn-small" data-action="cloud-pull">↓ Restore from cloud</button><button class="btn btn-secondary btn-small" data-action="cloud-push">↑ Back up to cloud</button></div><div class="small-note mt-16">Cloud restore replaces the current local dataset after confirmation. Cloud backup replaces the remote dataset for the signed-in account. Export a local backup first.</div></section>
        <section class="panel settings-panel danger-zone"><h3>Reset local data</h3><p>Delete all transactions, budgets, savings goals, debts and recurring rules from this browser. This cannot be undone without a backup.</p><button class="btn btn-danger btn-small" data-action="reset-data">Delete all local finance data</button><div class="small-note mt-16">This does not delete your Supabase account or cloud backup.</div></section>
      </div>`;
  }
  const views = { dashboard:dashboardView, transactions:transactionsView, budgets:budgetsView, goals:goalsView, debts:debtsView, recurring:recurringView, reports:reportsView, settings:settingsView };
  const titles = {dashboard:'Overview',transactions:'Transactions',budgets:'Budget planner',goals:'Savings goals',debts:'Debt manager',recurring:'Recurring',reports:'Reports',settings:'Settings & data'};
  function render() {
    if (!views[currentView]) currentView='dashboard';
    $('#viewRoot').innerHTML = views[currentView]();
    $('#pageTitle').textContent = titles[currentView];
    $('#pageEyebrow').textContent = currentView === 'dashboard' ? 'YOUR MONEY, IN FOCUS' : 'POCKETWISE WORKSPACE';
    $('#monthSelectWrap').classList.toggle('hidden', !['dashboard','transactions','budgets','reports'].includes(currentView));
    $('#monthFilter').value = selectedMonth;
    $$('.nav-link[data-view]').forEach(link => link.classList.toggle('active',link.dataset.view===currentView));
    if (currentView === 'settings') refreshCloudStatus();
  }
  function navigate(view) {
    currentView = views[view] ? view : 'dashboard';
    if (location.hash !== `#${currentView}`) { isApplyingHash=true; location.hash=currentView; isApplyingHash=false; }
    $('#sidebar').classList.remove('open');
    render();
  }

  function openModal(title, subtitle, body, options = {}) {
    const size = options.large ? 'large' : '';
    $('#modalRoot').innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-head"><div><h2 id="modalTitle">${escapeHTML(title)}</h2><p>${escapeHTML(subtitle || '')}</p></div><button type="button" class="modal-close" data-action="close-modal" aria-label="Close dialog">✕</button></div>${body}</section></div>`;
    const first = $('input,select,textarea,button', $('#modalRoot'));
    if (first) setTimeout(()=>first.focus(),20);
  }
  function closeModal() { $('#modalRoot').innerHTML=''; }
  function categoryOptions(type, value='') {
    return categoryList(type).map(c=>`<option value="${escapeHTML(c)}" ${c===value?'selected':''}>${escapeHTML(c)}</option>`).join('');
  }
  function transactionForm(existing = null) {
    const t = existing || {type:'expense',description:'',amount:'',category:'Groceries',date:todayISO(),account:'',notes:''};
    const type = t.type === 'income' ? 'income' : 'expense';
    openModal(existing?'Edit transaction':'Add transaction', 'Record money entering or leaving your accounts.', `<form id="transactionForm"><input type="hidden" name="id" value="${escapeHTML(t.id||'')}"><div class="form-grid"><div class="form-group"><label>Type</label><select class="select-field" name="type" id="txType"><option value="expense" ${type==='expense'?'selected':''}>Expense</option><option value="income" ${type==='income'?'selected':''}>Income</option></select></div><div class="form-group"><label>Amount (${escapeHTML(db.settings.currency)})</label><input class="field" name="amount" type="number" min="0.01" step="0.01" required value="${escapeHTML(t.amount)}" placeholder="0.00"></div><div class="form-group full"><label>Description</label><input class="field" name="description" required maxlength="100" value="${escapeHTML(t.description)}" placeholder="e.g. Monthly salary or grocery shopping"></div><div class="form-group"><label>Category</label><select class="select-field" name="category" id="txCategory">${categoryOptions(type,t.category)}</select></div><div class="form-group"><label>Date</label><input class="field" name="date" type="date" required value="${escapeHTML(t.date)}"></div><div class="form-group"><label>Account / payment method</label><input class="field" name="account" maxlength="60" value="${escapeHTML(t.account||'') }" placeholder="e.g. Capitec, cash, credit card"></div><div class="form-group"><label>Notes (optional)</label><input class="field" name="notes" maxlength="160" value="${escapeHTML(t.notes||'')}" placeholder="Add a note"></div></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary btn-small">Save transaction</button></div></form>`);
  }
  function budgetForm(existing=null) {
    const b=existing||{category:'Groceries',limit:'',month:selectedMonth};
    openModal(existing?'Edit category budget':'Create category budget','Set a monthly spending limit for one category.',`<form id="budgetForm"><input type="hidden" name="id" value="${escapeHTML(b.id||'')}"><div class="form-grid"><div class="form-group full"><label>Category</label><select class="select-field" name="category">${categoryOptions('expense',b.category)}</select></div><div class="form-group"><label>Monthly limit (${escapeHTML(db.settings.currency)})</label><input class="field" name="limit" type="number" step="0.01" min="0.01" required value="${escapeHTML(b.limit)}" placeholder="0.00"></div><div class="form-group"><label>Budget month</label><input class="field" type="month" name="month" required value="${escapeHTML(b.month)}"></div></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" type="submit">Save budget</button></div></form>`);
  }
  function goalForm(existing=null) {
    const g=existing||{name:'',target:'',saved:0,deadline:''};
    openModal(existing?'Edit savings goal':'Create savings goal','Give your savings a clear name and target amount.',`<form id="goalForm"><input type="hidden" name="id" value="${escapeHTML(g.id||'')}"><div class="form-grid"><div class="form-group full"><label>Goal name</label><input class="field" name="name" maxlength="70" required value="${escapeHTML(g.name)}" placeholder="e.g. Emergency fund"></div><div class="form-group"><label>Target amount (${escapeHTML(db.settings.currency)})</label><input class="field" name="target" type="number" min="0.01" step="0.01" required value="${escapeHTML(g.target)}"></div><div class="form-group"><label>Already saved (${escapeHTML(db.settings.currency)})</label><input class="field" name="saved" type="number" min="0" step="0.01" value="${escapeHTML(g.saved)}"></div><div class="form-group full"><label>Target date (optional)</label><input class="field" name="deadline" type="date" value="${escapeHTML(g.deadline||'')}"></div></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" type="submit">Save goal</button></div></form>`);
  }
  function contributionForm(goal) {
    openModal('Add to savings goal',`Add a contribution to “${goal.name}”.`,`<form id="contributionForm"><input type="hidden" name="id" value="${escapeHTML(goal.id)}"><div class="callout">Current balance: <strong>${money(goal.saved)}</strong> · Target: <strong>${money(goal.target)}</strong></div><div class="form-group"><label>Contribution amount (${escapeHTML(db.settings.currency)})</label><input class="field" name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00"></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" type="submit">Add contribution</button></div></form>`);
  }
  function debtForm(existing=null) {
    const d=existing||{name:'',original:'',balance:'',apr:'0',minPayment:'0'};
    openModal(existing?'Edit debt':'Add a debt','Track the current balance, interest rate and minimum payment.',`<form id="debtForm"><input type="hidden" name="id" value="${escapeHTML(d.id||'')}"><div class="form-grid"><div class="form-group full"><label>Debt name</label><input class="field" name="name" required maxlength="70" value="${escapeHTML(d.name)}" placeholder="e.g. Vehicle finance"></div><div class="form-group"><label>Original balance (${escapeHTML(db.settings.currency)})</label><input class="field" name="original" type="number" min="0" step="0.01" required value="${escapeHTML(d.original)}"></div><div class="form-group"><label>Current balance (${escapeHTML(db.settings.currency)})</label><input class="field" name="balance" type="number" min="0" step="0.01" required value="${escapeHTML(d.balance)}"></div><div class="form-group"><label>Annual interest rate (%)</label><input class="field" name="apr" type="number" min="0" max="100" step="0.01" value="${escapeHTML(d.apr)}"></div><div class="form-group"><label>Minimum payment (${escapeHTML(db.settings.currency)})</label><input class="field" name="minPayment" type="number" min="0" step="0.01" value="${escapeHTML(d.minPayment)}"></div></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" type="submit">Save debt</button></div></form>`);
  }
  function paymentForm(debt) {
    openModal('Record debt payment',`Add a repayment to “${debt.name}”.`,`<form id="paymentForm"><input type="hidden" name="id" value="${escapeHTML(debt.id)}"><div class="callout">Outstanding balance: <strong>${money(debt.balance)}</strong>. The repayment will also be recorded as an expense.</div><div class="form-grid"><div class="form-group"><label>Payment amount (${escapeHTML(db.settings.currency)})</label><input class="field" name="amount" type="number" min="0.01" max="${number(debt.balance)}" step="0.01" required placeholder="0.00"></div><div class="form-group"><label>Payment date</label><input class="field" name="date" type="date" value="${todayISO()}" required></div></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" type="submit">Record payment</button></div></form>`);
  }
  function recurringForm(existing=null) {
    const r=existing||{description:'',type:'expense',amount:'',category:'Housing',nextDate:todayISO(),frequency:'Monthly',active:true};
    openModal(existing?'Edit recurring item':'Add recurring item','Create a rule for a regular income or expense.',`<form id="recurringForm"><input type="hidden" name="id" value="${escapeHTML(r.id||'')}"><div class="form-grid"><div class="form-group"><label>Type</label><select class="select-field" name="type" id="recType"><option value="expense" ${r.type==='expense'?'selected':''}>Expense</option><option value="income" ${r.type==='income'?'selected':''}>Income</option></select></div><div class="form-group"><label>Amount (${escapeHTML(db.settings.currency)})</label><input class="field" name="amount" type="number" min="0.01" step="0.01" required value="${escapeHTML(r.amount)}"></div><div class="form-group full"><label>Description</label><input class="field" name="description" maxlength="100" required value="${escapeHTML(r.description)}" placeholder="e.g. Monthly rent"></div><div class="form-group"><label>Category</label><select class="select-field" name="category" id="recCategory">${categoryOptions(r.type,r.category)}</select></div><div class="form-group"><label>Next due date</label><input class="field" type="date" name="nextDate" required value="${escapeHTML(r.nextDate)}"></div><div class="form-group"><label>Frequency</label><select class="select-field" name="frequency"><option ${r.frequency==='Weekly'?'selected':''}>Weekly</option><option ${r.frequency==='Fortnightly'?'selected':''}>Fortnightly</option><option ${r.frequency==='Monthly'?'selected':''}>Monthly</option><option ${r.frequency==='Quarterly'?'selected':''}>Quarterly</option><option ${r.frequency==='Yearly'?'selected':''}>Yearly</option></select></div></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" type="submit">Save recurring item</button></div></form>`);
  }

  function addTransaction(t) {
    db.transactions.push({id:makeId(),createdAt:new Date().toISOString(),...t,amount:number(t.amount)});
    saveData();
  }
  function updateById(collection,id,changes) {
    const index=db[collection].findIndex(item=>item.id===id);
    if(index<0)return false;
    db[collection][index]={...db[collection][index],...changes};saveData();return true;
  }
  function confirmDelete(message, callback) {
    openModal('Confirm deletion','This action cannot be undone.',`<p class="muted" style="font-size:12px">${escapeHTML(message)}</p><div class="modal-actions"><button class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-danger btn-small" data-action="confirm-delete">Delete</button></div>`);
    $('#modalRoot').dataset.confirmDelete='pending';
    pendingDelete=callback;
  }
  let pendingDelete=null;

  function processRecurring() {
    const today=todayISO(); let made=0; const created=[];
    db.recurring.forEach(r=>{
      if(r.active===false || r.nextDate>today)return;
      let next=r.nextDate; let count=0;
      while(next<=today && count<120) {
        created.push({id:makeId(),createdAt:new Date().toISOString(),date:next,type:r.type,amount:number(r.amount),description:r.description,category:r.category,account:'Recurring',notes:`Created from recurring rule (${r.frequency}).`});
        next=advanceDate(next,r.frequency);count++;made++;
      }
      r.nextDate=next;
    });
    if(made){db.transactions.push(...created);saveData();toast(`${made} recurring transaction${made===1?'':'s'} added.`,'success');}
    else toast('There are no due recurring items.');
    render();
  }
  function advanceDate(iso, frequency) {
    const [y,m,d]=iso.split('-').map(Number); const date=new Date(y,m-1,d);
    if(frequency==='Weekly')date.setDate(date.getDate()+7);
    else if(frequency==='Fortnightly')date.setDate(date.getDate()+14);
    else if(frequency==='Monthly'||frequency==='Quarterly'||frequency==='Yearly'){
      const months=frequency==='Monthly'?1:frequency==='Quarterly'?3:12;
      const desiredDay=date.getDate();date.setDate(1);date.setMonth(date.getMonth()+months);
      const lastDay=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();date.setDate(Math.min(desiredDay,lastDay));
    }
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  }

  function parseCSV(text) {
    const firstLine=(text.split(/\r?\n/).find(line=>line.trim())||'');
    const candidates=[',',';','\t'];
    const delimiter=candidates.sort((a,b)=>firstLine.split(b).length-firstLine.split(a).length)[0];
    const rows=[];let row=[],field='',quoted=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i],next=text[i+1];
      if(ch==='"'&&quoted&&next==='"'){field+='"';i++;}
      else if(ch==='"'){quoted=!quoted;}
      else if(ch===delimiter&&!quoted){row.push(field);field='';}
      else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&next==='\n')i++;row.push(field);if(row.some(v=>v.trim()!==''))rows.push(row);row=[];field='';}
      else field+=ch;
    }
    row.push(field);if(row.some(v=>v.trim()!==''))rows.push(row);
    return rows;
  }
  function normaliseHeader(header){return String(header||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
  function findHeader(headers, patterns){return headers.findIndex(h=>patterns.some(p=>p.test(normaliseHeader(h))));}
  function parseAmount(value){
    if(value===null||value===undefined)return 0;
    let s=String(value).trim().replace(/[R$€£\s]/g,'');
    if(!s)return 0;
    const paren=/^\(.*\)$/.test(s);s=s.replace(/[()]/g,'').replace(/,/g,'');
    const n=Number(s);return Number.isFinite(n)?(paren?-n:n):0;
  }
  function parseStatementDate(value){
    const s=String(value||'').trim();if(!s)return '';
    if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
    let m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
    if(m){let a=Number(m[1]),b=Number(m[2]),y=Number(m[3]);if(y<100)y+=2000;let day,month;if(a>12){day=a;month=b;}else if(b>12){month=a;day=b;}else{day=a;month=b;}if(month>=1&&month<=12&&day>=1&&day<=31)return `${y}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;}
    const d=new Date(s);if(!Number.isNaN(d.getTime()))return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    return '';
  }
  function guessCategory(description,type){
    const s=String(description||'').toLowerCase();
    if(type==='income'){
      if(/salary|payroll|remuneration|wages/.test(s))return 'Salary';
      if(/family|transfer from|e wallet received/.test(s))return 'Family support';
      return 'Other';
    }
    if(/checkers|shoprite|pick n pay|pick ?n ?pay|woolworths|spar|food lovers|grocery|makro|pnp/.test(s))return 'Groceries';
    if(/shell|engen|sasol|petrol|fuel|bp |totalenergies|uber|bolt|taxi|parking/.test(s))return 'Transport';
    if(/rent|bond|landlord/.test(s))return 'Housing';
    if(/eskom|electricity|municipal|water|rates/.test(s))return 'Utilities';
    if(/insurance|outsurance|santam|discovery insure|miway/.test(s))return 'Insurance';
    if(/netflix|spotify|showmax|youtube premium|apple.com|google storage|subscription/.test(s))return 'Subscriptions';
    if(/restaurant|takeaway|mcdonald|kfc|nandos|steers|debonairs|uber eats|mr d/.test(s))return 'Eating out';
    if(/pharmacy|clicks|dis-chem|doctor|medical/.test(s))return 'Health';
    if(/clothing|zara|h&m|mr price|fashion/.test(s))return 'Shopping';
    return 'Other';
  }
  function importModal() {
    openModal('Import a bank statement','Import a CSV export from Capitec or another bank. Review the column mapping before adding records.',`<label class="file-drop" for="csvFile"><div style="font-size:23px;color:#8fb9ff">⇧</div><strong>Choose a CSV statement</strong><small>CSV files only · Your file is processed in this browser</small><input type="file" id="csvFile" accept=".csv,text/csv"></label><div id="csvMappingArea"></div>`,{large:true});
  }
  function renderCSVMapping() {
    if(!csvState)return;
    const headers=csvState.headers;
    const options=(selected)=>`<option value="-1">— Not mapped —</option>${headers.map((h,i)=>`<option value="${i}" ${Number(selected)===i?'selected':''}>${escapeHTML(h||`Column ${i+1}`)}</option>`).join('')}`;
    const map=csvState.map;
    const preview=csvState.rows.slice(0,5).map(row=>`<tr>${row.slice(0,headers.length).map(v=>`<td>${escapeHTML(v)}</td>`).join('')}</tr>`).join('');
    $('#csvMappingArea').innerHTML=`<div class="divider"></div><div class="section-heading"><div><h2 style="font-size:13px">Map your columns</h2><p>${csvState.rows.length} rows detected. Choose which columns contain each value.</p></div><span class="pill">Preview</span></div>
      <div class="mapping-grid"><div class="form-group"><label>Date column</label><select class="select-field" id="mapDate">${options(map.date)}</select></div><div class="form-group"><label>Description column</label><select class="select-field" id="mapDescription">${options(map.description)}</select></div><div class="form-group"><label>Amount column</label><select class="select-field" id="mapAmount">${options(map.amount)}</select></div><div class="form-group"><label>Debit column (optional)</label><select class="select-field" id="mapDebit">${options(map.debit)}</select></div><div class="form-group"><label>Credit column (optional)</label><select class="select-field" id="mapCredit">${options(map.credit)}</select></div><div class="form-group"><label>Category column (optional)</label><select class="select-field" id="mapCategory">${options(map.category)}</select></div></div>
      <div class="small-note mt-16">Use either one signed amount column (negative = expense, positive = income) or separate debit and credit columns. If your statement uses separate debit and credit columns, map both of them.</div>
      <div class="preview-table"><table class="data-table"><thead><tr>${headers.map(h=>`<th>${escapeHTML(h)}</th>`).join('')}</tr></thead><tbody>${preview}</tbody></table></div>
      <div class="modal-actions"><button class="btn btn-ghost btn-small" data-action="close-modal">Cancel</button><button class="btn btn-primary btn-small" data-action="commit-csv">Import transactions</button></div>`;
  }
  function prepareCSVImport(fileText) {
    const rows=parseCSV(fileText.replace(/^\uFEFF/,''));
    if(rows.length<2){toast('The CSV file does not contain a header and transaction rows.','error');return;}
    const headers=rows[0].map(h=>h.trim());const dataRows=rows.slice(1).filter(r=>r.some(x=>String(x).trim()!==''));
    const map={date:findHeader(headers,[/date/]),description:findHeader(headers,[/description|details|narrative|reference|merchant|payee/]),amount:findHeader(headers,[/^amount$|transaction amount|value/]),debit:findHeader(headers,[/debit|withdrawal|money out/]),credit:findHeader(headers,[/credit|deposit|money in/]),category:findHeader(headers,[/category|type/])};
    csvState={headers,rows:dataRows,map};renderCSVMapping();
  }
  function commitCSVImport() {
    if(!csvState)return;
    const map={date:Number($('#mapDate').value),description:Number($('#mapDescription').value),amount:Number($('#mapAmount').value),debit:Number($('#mapDebit').value),credit:Number($('#mapCredit').value),category:Number($('#mapCategory').value)};
    if(map.date<0||map.description<0||((map.amount<0)&&(map.debit<0||map.credit<0))){toast('Map date, description, and either an amount or debit/credit columns.','error');return;}
    const existing=new Set(db.transactions.map(t=>`${t.date}|${String(t.description).toLowerCase()}|${number(t.amount).toFixed(2)}|${t.type}`));
    let imported=0,skipped=0,invalid=0;
    csvState.rows.forEach(row=>{
      const date=parseStatementDate(row[map.date]);const description=String(row[map.description]||'').trim();
      let amount=0,type='expense';
      if(map.amount>=0){amount=parseAmount(row[map.amount]);type=amount<0?'expense':'income';amount=Math.abs(amount);}
      else {const debit=map.debit>=0?Math.abs(parseAmount(row[map.debit])):0;const credit=map.credit>=0?Math.abs(parseAmount(row[map.credit])):0;amount=credit||debit;type=credit>0?'income':'expense';}
      if(!date||!description||!amount){invalid++;return;}
      let category=map.category>=0?String(row[map.category]||'').trim():'';
      const allowed=categoryList(type);if(!category||!allowed.includes(category))category=guessCategory(description,type);
      const dedupe=`${date}|${description.toLowerCase()}|${amount.toFixed(2)}|${type}`;
      if(existing.has(dedupe)){skipped++;return;}
      existing.add(dedupe);db.transactions.push({id:makeId(),createdAt:new Date().toISOString(),date,description,amount,type,category,account:'Imported statement',notes:'Imported from CSV statement.'});imported++;
    });
    csvState=null;saveData();closeModal();render();toast(`${imported} imported · ${skipped} duplicates skipped · ${invalid} invalid rows ignored.`,imported?'success':'');
  }

  function downloadFile(filename, content, mime='text/plain;charset=utf-8') {
    const blob=new Blob([content],{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function backupData() {
    const safe={...db,settings:{currency:db.settings.currency,customExpenseCategories:db.settings.customExpenseCategories||[],customIncomeCategories:db.settings.customIncomeCategories||[]}};
    downloadFile(`pocketwise-backup-${todayISO()}.json`,JSON.stringify(safe,null,2),'application/json');toast('Backup downloaded. Store it somewhere safe.','success');
  }
  function csvCell(value){const s=String(value??'');return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;}
  function exportTransactions(items=sortNewest(db.transactions)) {
    const rows=[['Date','Type','Description','Category','Amount','Account','Notes'],...items.map(t=>[t.date,t.type,t.description,t.category,number(t.amount).toFixed(2),t.account||'',t.notes||''])];
    downloadFile(`pocketwise-transactions-${todayISO()}.csv`,rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('Transactions CSV exported.','success');
  }
  function exportReport() {
    const tx=monthTransactions();const sums=totals(tx);const rows=[['Pocketwise monthly report',monthLabel(selectedMonth)],['Income',sums.income.toFixed(2)],['Expenses',sums.expenses.toFixed(2)],['Net', (sums.income-sums.expenses).toFixed(2)],[],['Expense category','Amount'],...([...new Set(tx.filter(t=>t.type==='expense').map(t=>t.category))].map(c=>[c,sumCategory(tx,c).toFixed(2)])),[],['Date','Type','Description','Category','Amount'],...sortNewest(tx).map(t=>[t.date,t.type,t.description,t.category,number(t.amount).toFixed(2)])];
    downloadFile(`pocketwise-report-${selectedMonth}.csv`,rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('Monthly report exported.','success');
  }
  function restoreBackup(file) {
    const reader=new FileReader();reader.onload=()=>{try{const incoming=JSON.parse(reader.result);if(!incoming||!Array.isArray(incoming.transactions)||!Array.isArray(incoming.budgets)||!Array.isArray(incoming.goals)||!Array.isArray(incoming.debts)||!Array.isArray(incoming.recurring))throw new Error('This does not look like a Pocketwise backup.');if(!confirm('Restore this backup? It will replace all current local finance data. Export a backup first if you may need the current data.'))return;const settings={...db.settings,currency:incoming.settings?.currency||'ZAR',customExpenseCategories:incoming.settings?.customExpenseCategories||[],customIncomeCategories:incoming.settings?.customIncomeCategories||[]};db={...defaultData(),...incoming,settings};saveData();render();toast('Backup restored successfully.','success');}catch(e){toast(e.message||'Could not read that backup file.','error');}};reader.readAsText(file);
  }

  let cachedSupabaseClient = null;
  let cachedSupabaseConfig = '';
  function supabaseClient() {
    const url=(db.settings.supabaseUrl||'').trim(),key=(db.settings.supabaseKey||'').trim();
    if(!url||!key)return null;
    if(!window.supabase?.createClient){toast('Supabase client could not load. Check your internet connection.','error');return null;}
    const fingerprint = `${url}|${key}`;
    if(cachedSupabaseClient && cachedSupabaseConfig === fingerprint) return cachedSupabaseClient;
    try{cachedSupabaseClient=window.supabase.createClient(url,key,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}});cachedSupabaseConfig=fingerprint;return cachedSupabaseClient;}catch(e){toast(`Supabase configuration error: ${e.message}`,'error');return null;}
  }
  function setCloudStatus(message, error=false){const el=$('#cloudStatus');if(el){el.textContent=message;el.style.color=error?'#ff9ba7':'#8fa2b9';}}
  async function refreshCloudStatus(){
    const client=supabaseClient();if(!client){setCloudStatus('Not connected. Your data remains on this device.');return;}
    try{const {data:{session}}=await client.auth.getSession();setCloudStatus(session?`Signed in as ${session.user.email}. Cloud sync is ready.`:'Connection details saved. Sign in to use cloud sync.');}catch(e){setCloudStatus(e.message,true);}
  }
  function cloudPayload(){return {version:VERSION,updatedAt:db.updatedAt,transactions:db.transactions,budgets:db.budgets,goals:db.goals,debts:db.debts,recurring:db.recurring,settings:{currency:db.settings.currency,customExpenseCategories:db.settings.customExpenseCategories||[],customIncomeCategories:db.settings.customIncomeCategories||[]}};}
  async function cloudAuth(mode){
    const client=supabaseClient();if(!client)return;
    const email=$('#cloudEmail')?.value.trim(),password=$('#cloudPassword')?.value;
    if(!email||!password){toast('Enter your email address and password first.','error');return;}
    setCloudStatus(mode==='signup'?'Creating account…':'Signing in…');
    try{
      const result=mode==='signup'?await client.auth.signUp({email,password}):await client.auth.signInWithPassword({email,password});
      if(result.error)throw result.error;
      setCloudStatus(result.data.session?`Signed in as ${result.data.user.email}. Cloud sync is ready.`:'Account request submitted. Check your email if confirmation is enabled.');
      toast(mode==='signup'?'Account request submitted.':'Signed in successfully.','success');
    }catch(e){setCloudStatus(e.message,true);toast(e.message,'error');}
  }
  async function cloudLogout(){const client=supabaseClient();if(!client)return;const {error}=await client.auth.signOut();if(error){toast(error.message,'error');return;}setCloudStatus('Signed out. Your local data remains on this device.');toast('Signed out.');}
  async function cloudPush(){
    const client=supabaseClient();if(!client)return;
    try{const {data:{user},error:authError}=await client.auth.getUser();if(authError)throw authError;if(!user){toast('Sign in before backing up to the cloud.','error');return;}if(!confirm('Upload your current local budget data to Supabase? This replaces the cloud backup for this account.'))return;
      setCloudStatus('Uploading local data…');const payload=cloudPayload();const {error}=await client.from('budget_data').upsert({user_id:user.id,data:payload,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error;setCloudStatus(`Cloud backup updated at ${new Date().toLocaleString('en-ZA')}.`);toast('Cloud backup completed.','success');
    }catch(e){setCloudStatus(e.message,true);toast(e.message,'error');}
  }
  async function cloudPull(){
    const client=supabaseClient();if(!client)return;
    try{const {data:{user},error:authError}=await client.auth.getUser();if(authError)throw authError;if(!user){toast('Sign in before restoring from the cloud.','error');return;}if(!confirm('Restore your cloud backup? This replaces all current local finance data. Download a local backup first.'))return;
      setCloudStatus('Downloading cloud data…');const {data,error}=await client.from('budget_data').select('data,updated_at').eq('user_id',user.id).maybeSingle();if(error)throw error;if(!data?.data)throw new Error('No cloud backup was found for this account.');const cloud=data.data;if(!Array.isArray(cloud.transactions)||!Array.isArray(cloud.budgets)||!Array.isArray(cloud.goals)||!Array.isArray(cloud.debts)||!Array.isArray(cloud.recurring))throw new Error('The cloud backup has an unsupported format.');const settings={...db.settings,currency:cloud.settings?.currency||'ZAR',customExpenseCategories:cloud.settings?.customExpenseCategories||[],customIncomeCategories:cloud.settings?.customIncomeCategories||[]};db={...defaultData(),...cloud,settings,updatedAt:data.updated_at||cloud.updatedAt||new Date().toISOString()};saveData();render();setCloudStatus(`Restored cloud data updated ${new Date(data.updated_at||cloud.updatedAt).toLocaleString('en-ZA')}.`);toast('Cloud data restored.','success');
    }catch(e){setCloudStatus(e.message,true);toast(e.message,'error');}
  }

  document.addEventListener('click', async event => {
    const viewLink=event.target.closest('[data-view-link],[data-view]');
    if(viewLink && !viewLink.matches('.nav-link')){event.preventDefault();navigate(viewLink.dataset.viewLink||viewLink.dataset.view);return;}
    const actionEl=event.target.closest('[data-action]');if(!actionEl)return;
    const action=actionEl.dataset.action,id=actionEl.dataset.id;
    if(action==='backdrop-close'&&event.target===actionEl){closeModal();return;}
    if(action==='close-modal'){closeModal();return;}
    if(action==='confirm-delete'){closeModal();if(pendingDelete){pendingDelete();pendingDelete=null;}return;}
    if(action==='add-transaction'){transactionForm();return;}
    if(action==='edit-transaction'){const t=db.transactions.find(x=>x.id===id);if(t)transactionForm(t);return;}
    if(action==='delete-transaction'){confirmDelete('Delete this transaction?',()=>{db.transactions=db.transactions.filter(x=>x.id!==id);saveData();render();toast('Transaction deleted.');});return;}
    if(action==='add-budget'){budgetForm();return;}
    if(action==='edit-budget'){const b=db.budgets.find(x=>x.id===id);if(b)budgetForm(b);return;}
    if(action==='delete-budget'){confirmDelete('Remove this category budget?',()=>{db.budgets=db.budgets.filter(x=>x.id!==id);saveData();render();toast('Budget removed.');});return;}
    if(action==='add-goal'){goalForm();return;}
    if(action==='edit-goal'){const g=db.goals.find(x=>x.id===id);if(g)goalForm(g);return;}
    if(action==='contribute-goal'){const g=db.goals.find(x=>x.id===id);if(g)contributionForm(g);return;}
    if(action==='delete-goal'){confirmDelete('Delete this savings goal and its saved progress record?',()=>{db.goals=db.goals.filter(x=>x.id!==id);saveData();render();toast('Savings goal deleted.');});return;}
    if(action==='add-debt'){debtForm();return;}
    if(action==='edit-debt'){const d=db.debts.find(x=>x.id===id);if(d)debtForm(d);return;}
    if(action==='pay-debt'){const d=db.debts.find(x=>x.id===id);if(d)paymentForm(d);return;}
    if(action==='delete-debt'){confirmDelete('Remove this debt from the debt manager? Existing repayment transactions will remain.',()=>{db.debts=db.debts.filter(x=>x.id!==id);saveData();render();toast('Debt removed.');});return;}
    if(action==='add-recurring'){recurringForm();return;}
    if(action==='edit-recurring'){const r=db.recurring.find(x=>x.id===id);if(r)recurringForm(r);return;}
    if(action==='toggle-recurring'){const r=db.recurring.find(x=>x.id===id);if(r){r.active=r.active===false;saveData();render();toast(r.active?'Recurring item resumed.':'Recurring item paused.');}return;}
    if(action==='delete-recurring'){confirmDelete('Delete this recurring rule? Transactions already created from it will remain.',()=>{db.recurring=db.recurring.filter(x=>x.id!==id);saveData();render();toast('Recurring rule deleted.');});return;}
    if(action==='process-recurring'){processRecurring();return;}
    if(action==='go-import'){importModal();return;}
    if(action==='commit-csv'){commitCSVImport();return;}
    if(action==='export-transactions'){exportTransactions(currentView==='transactions'||currentView==='reports'?monthTransactions():db.transactions);return;}
    if(action==='export-report'){exportReport();return;}
    if(action==='backup-json'){backupData();return;}
    if(action==='reset-data'){confirmDelete('Permanently remove all local finance data from this browser?',()=>{const fresh=defaultData();fresh.settings.currency=db.settings.currency;fresh.settings.supabaseUrl=db.settings.supabaseUrl;fresh.settings.supabaseKey=db.settings.supabaseKey;db=fresh;saveData();render();toast('Local finance data reset.','success');});return;}
    if(action==='add-category'){
      const type=actionEl.dataset.type;const input=$(type==='income'?'#newIncomeCategory':'#newExpenseCategory');const value=input?.value.trim();if(!value){toast('Enter a category name first.','error');return;}const prop=type==='income'?'customIncomeCategories':'customExpenseCategories';if([...categoryList(type)].some(c=>c.toLowerCase()===value.toLowerCase())){toast('That category already exists.');return;}db.settings[prop].push(value);saveData();render();toast('Category added.','success');return;
    }
    if(action==='save-supabase-config'){db.settings.supabaseUrl=$('#supabaseUrl')?.value.trim()||'';db.settings.supabaseKey=$('#supabaseKey')?.value.trim()||'';saveData();refreshCloudStatus();toast('Supabase connection details saved locally.','success');return;}
    if(action==='clear-supabase-config'){db.settings.supabaseUrl='';db.settings.supabaseKey='';saveData();render();toast('Supabase connection details cleared.');return;}
    if(action==='cloud-signup'){await cloudAuth('signup');return;}
    if(action==='cloud-login'){await cloudAuth('login');return;}
    if(action==='cloud-logout'){await cloudLogout();return;}
    if(action==='cloud-push'){await cloudPush();return;}
    if(action==='cloud-pull'){await cloudPull();return;}
  });

  document.addEventListener('submit', event => {
    const form=event.target;if(!form.id)return;event.preventDefault();const fd=new FormData(form);const data=Object.fromEntries(fd.entries());
    if(form.id==='transactionForm'){
      const item={type:data.type,amount:number(data.amount),description:data.description.trim(),category:data.category,date:data.date,account:data.account.trim(),notes:data.notes.trim()};
      if(data.id)updateById('transactions',data.id,item);else addTransaction(item);
      closeModal();render();toast(data.id?'Transaction updated.':'Transaction added.','success');
    }
    if(form.id==='budgetForm'){
      const item={category:data.category,limit:number(data.limit),month:data.month};
      const duplicate=db.budgets.find(b=>b.month===item.month&&b.category===item.category&&b.id!==data.id);
      if(duplicate){toast('A budget already exists for that category and month. Edit the existing one instead.','error');return;}
      if(data.id)updateById('budgets',data.id,item);else db.budgets.push({id:makeId(),...item});saveData();closeModal();render();toast('Budget saved.','success');
    }
    if(form.id==='goalForm'){
      const item={name:data.name.trim(),target:number(data.target),saved:number(data.saved),deadline:data.deadline};
      if(data.id)updateById('goals',data.id,item);else db.goals.push({id:makeId(),...item});saveData();closeModal();render();toast('Savings goal saved.','success');
    }
    if(form.id==='contributionForm'){
      const goal=db.goals.find(g=>g.id===data.id);if(goal){goal.saved=number(goal.saved)+number(data.amount);saveData();closeModal();render();toast('Savings contribution added.','success');}
    }
    if(form.id==='debtForm'){
      const item={name:data.name.trim(),original:number(data.original),balance:number(data.balance),apr:number(data.apr),minPayment:number(data.minPayment)};
      if(data.id)updateById('debts',data.id,item);else db.debts.push({id:makeId(),...item});saveData();closeModal();render();toast('Debt saved.','success');
    }
    if(form.id==='paymentForm'){
      const debt=db.debts.find(d=>d.id===data.id);const amount=number(data.amount);if(debt&&amount>0&&amount<=number(debt.balance)){
        debt.balance=Math.max(0,number(debt.balance)-amount);addTransaction({type:'expense',amount,description:`Debt repayment — ${debt.name}`,category:'Debt payments',date:data.date,account:'Debt repayment',notes:'Recorded from Debt Manager.'});saveData();closeModal();render();toast('Debt payment recorded.','success');
      }else toast('Payment amount must be greater than zero and no more than the outstanding balance.','error');
    }
    if(form.id==='recurringForm'){
      const item={description:data.description.trim(),type:data.type,amount:number(data.amount),category:data.category,nextDate:data.nextDate,frequency:data.frequency,active:true};
      if(data.id){const old=db.recurring.find(r=>r.id===data.id);if(old)item.active=old.active!==false;updateById('recurring',data.id,item);}else db.recurring.push({id:makeId(),...item});saveData();closeModal();render();toast('Recurring item saved.','success');
    }
  });

  document.addEventListener('change', event => {
    const el=event.target;
    if(el.id==='monthFilter'){selectedMonth=el.value||monthISO();render();}
    if(el.id==='txType'){$('#txCategory').innerHTML=categoryOptions(el.value,el.value==='income'?'Salary':'Groceries');}
    if(el.id==='recType'){$('#recCategory').innerHTML=categoryOptions(el.value,el.value==='income'?'Salary':'Other');}
    if(el.id==='currencySetting'){db.settings.currency=el.value;saveData();render();toast('Currency preference updated.','success');}
    if(el.id==='csvFile'&&el.files?.[0]){const file=el.files[0];if(!file.name.toLowerCase().endsWith('.csv')){toast('Please choose a CSV file.','error');return;}const reader=new FileReader();reader.onload=()=>prepareCSVImport(String(reader.result));reader.onerror=()=>toast('Could not read the selected file.','error');reader.readAsText(file);}
    if(el.id==='restoreFile'&&el.files?.[0])restoreBackup(el.files[0]);
    if(el.id.startsWith('map')){const key={mapDate:'date',mapDescription:'description',mapAmount:'amount',mapDebit:'debit',mapCredit:'credit',mapCategory:'category'}[el.id];if(key&&csvState)csvState.map[key]=Number(el.value);}
  });
  document.addEventListener('input', event => {
    if(event.target.id==='transactionSearch'||event.target.id==='transactionType'||event.target.id==='transactionCategory')filterTransactionTable();
  });
  function filterTransactionTable(){
    const body=$('#transactionsBody');if(!body)return;
    const query=($('#transactionSearch')?.value||'').toLowerCase(),type=$('#transactionType')?.value||'all',category=$('#transactionCategory')?.value||'all';
    const filtered=monthTransactions().filter(t=>(type==='all'||t.type===type)&&(category==='all'||t.category===category)&&(`${t.description} ${t.category} ${t.account||''}`.toLowerCase().includes(query)));
    body.innerHTML=renderTransactionRows(filtered);
  }

  $('#mobileMenu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  $('#quickAddBtn').addEventListener('click',()=>transactionForm());
  $('#monthFilter').value=selectedMonth;
  $('#monthFilter').addEventListener('change',()=>{selectedMonth=$('#monthFilter').value||monthISO();render();});
  window.addEventListener('hashchange',()=>{if(isApplyingHash)return;currentView=location.hash.replace('#','');render();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});

  if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost')){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(err=>console.warn('Service worker registration failed',err)));
  }
  render();
})();
