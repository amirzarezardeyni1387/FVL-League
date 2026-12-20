/* ==========================================================================
   FVL VIRTUAL LEAGUE - COMPLETE SCRIPT
   ========================================================================== */

   const NHOST_SUBDOMAIN = 'derwgouszlsrvydnzwgv';
   const NHOST_REGION = 'eu-central-1';
   
   const NHOST_GRAPHQL_URL = `https://${NHOST_SUBDOMAIN}.graphql.${NHOST_REGION}.nhost.run/v1`;
   const NHOST_STORAGE_URL = `https://${NHOST_SUBDOMAIN}.storage.${NHOST_REGION}.nhost.run/v1`;
   
   async function nhostGraphQL(query, variables = {}) {
       const res = await fetch(NHOST_GRAPHQL_URL, {
           method: 'POST',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ query, variables })
       });
       const json = await res.json();
       if (json.errors && json.errors.length) {
           return { data: null, error: json.errors[0] };
       }
       return { data: json.data, error: null };
   }
   
   function normalizeTransferRow(row) {
       return {
           ...row,
           targetTeam: row.target_team ?? row.targetTeam ?? ''
       };
   }
   
   // آداپتور سازگار با فراخوانی‌های موجود در script.js
   const _supabase = {
       from(table) {
           const state = {
               table,
               filters: [],
               orderBy: null,
               singleMode: false,
               action: 'select',
               payload: null,
               conflictCol: null
           };
   
           const exec = async () => {
               if (state.action === 'select') {
                   const whereParts = state.filters.map(f => {
                       const val = typeof f.val === 'number' ? f.val : `"${String(f.val).replace(/"/g, '\\"')}"`;
                       return `${f.col}: {_eq: ${val}}`;
                   });
                   const whereArg = whereParts.length ? `(where: {${whereParts.join(', ')}}` : '';
                   const orderArg = state.orderBy
                       ? `${whereArg ? ', ' : '('}order_by: {${state.orderBy.col}: ${state.orderBy.asc ? 'asc' : 'desc'}}`
                       : '';
                   const args = (whereArg || orderArg) ? `${whereArg}${orderArg})` : '';
   
                   const fieldsMap = {
                       team_budgets: 'id budget',
                       team_squads: 'team_id squad_url tactic_url',
                       transfer_requests: 'id team target_team type typelabel playername price status date',
                       news: 'id title category content date',
                       league_data: 'key value',
                       standings: 'id name played won drawn lost gf ga gd points'
                   };
   
                   const query = `query { ${table}${args} { ${fieldsMap[table]} } }`;
                   const { data, error } = await nhostGraphQL(query);
                   if (error) return { data: null, error };
   
                   let rows = data[table] || [];
                   if (table === 'transfer_requests') rows = rows.map(normalizeTransferRow);
                   if (state.singleMode) return { data: rows[0] || null, error: null };
                   return { data: rows, error: null };
               }
   
               if (state.action === 'insert') {
                   const rows = (Array.isArray(state.payload) ? state.payload : [state.payload]).map(r => {
                       if (table === 'transfer_requests') {
                           const { targetTeam, ...rest } = r;
                           return { ...rest, target_team: targetTeam ?? r.target_team ?? '' };
                       }
                       return r;
                   });
                   const mutation = `
                       mutation($objects: [${table}_insert_input!]!) {
                           insert_${table}(objects: $objects) { affected_rows }
                       }
                   `;
                   const { error } = await nhostGraphQL(mutation, { objects: rows });
                   return { data: null, error };
               }
   
               if (state.action === 'upsert') {
                   const rows = (Array.isArray(state.payload) ? state.payload : [state.payload]);
                   const constraint = `${table}_pkey`;
                   const updateCols = Object.keys(rows[0] || {}).filter(k => k !== state.conflictCol);
                   const mutation = `
                       mutation($objects: [${table}_insert_input!]!) {
                           insert_${table}(
                               objects: $objects,
                               on_conflict: { constraint: ${constraint}, update_columns: [${updateCols.join(', ')}] }
                           ) { affected_rows }
                       }
                   `;
                   const { error } = await nhostGraphQL(mutation, { objects: rows });
                   return { data: null, error };
               }
   
               if (state.action === 'update') {
                   const f = state.filters[0];
                   const val = typeof f.val === 'number' ? f.val : `"${String(f.val).replace(/"/g, '\\"')}"`;
                   const setEntries = Object.entries(state.payload).map(([k, v]) => {
                       if (v === null) return `${k}: null`;
                       if (typeof v === 'boolean' || typeof v === 'number') return `${k}: ${v}`;
                       if (typeof v === 'object') return `${k}: ${JSON.stringify(JSON.stringify(v))}`;
                       return `${k}: "${String(v).replace(/"/g, '\\"')}"`;
                   });
                   const mutation = `
                       mutation {
                           update_${table}(where: {${f.col}: {_eq: ${val}}}, _set: {${setEntries.join(', ')}}) {
                               affected_rows
                           }
                       }
                   `;
                   const { error } = await nhostGraphQL(mutation);
                   return { data: null, error };
               }
   
               if (state.action === 'delete') {
                   const f = state.filters[0];
                   const val = typeof f.val === 'number' ? f.val : `"${String(f.val).replace(/"/g, '\\"')}"`;
                   const mutation = `
                       mutation {
                           delete_${table}(where: {${f.col}: {_eq: ${val}}}) {
                               affected_rows
                           }
                       }
                   `;
                   const { error } = await nhostGraphQL(mutation);
                   return { data: null, error };
               }
           };
   
           const builder = {
               select() { state.action = 'select'; return builder; },
               eq(col, val) { state.filters.push({ col, val }); return builder; },
               order(col, opts = {}) { state.orderBy = { col, asc: !!opts.ascending }; return builder; },
               maybeSingle() { state.singleMode = true; return exec(); },
               insert(payload) { state.action = 'insert'; state.payload = payload; return exec(); },
               upsert(payload, opts = {}) { state.action = 'upsert'; state.payload = payload; state.conflictCol = opts.onConflict || 'id'; return exec(); },
               update(payload) { state.action = 'update'; state.payload = payload; return builder; },
               delete() { state.action = 'delete'; return builder; },
               then(resolve, reject) { return exec().then(resolve, reject); }
           };
   
           return builder;
       },
   
       storage: {
           from(bucket) {
               return {
                   async upload(fileName, file) {
                       const formData = new FormData();
                       formData.append('file[]', file, fileName);
                       const res = await fetch(`${NHOST_STORAGE_URL}/files`, {
                           method: 'POST',
                           headers: { 'x-nhost-bucket-id': bucket },
                           body: formData
                       });
                       if (!res.ok) return { data: null, error: new Error(`Upload failed: ${res.status}`) };
                       const json = await res.json();
                       const fileId = json?.processedFiles?.[0]?.id || json?.id;
                       return { data: { id: fileId }, error: null };
                   },
                   getPublicUrl(fileId) {
                       return {
                           data: { publicUrl: `${NHOST_STORAGE_URL}/files/${fileId}` }
                       };
                   }
               };
           }
       }
   };
   async function getTeamBudgets() {
    const { data, error } = await _supabase
        .from('team_budgets')
        .select('*');

    if (error) {
        console.error('خطا در خواندن بودجه‌ها:', error);
        return {};
    }

    const budgetsObj = {};
    if (data) {
        data.forEach(item => {
            budgetsObj[item.id] = item.budget;
        });
    }
    return budgetsObj;
}
   // ذخیره یا بروزرسانی بودجه تیم توسط ادمین در دیتابیس
   async function saveTeamBudget(teamId) {
       const inputEl = document.getElementById(`budget_input_${teamId}`);
       if (!inputEl) return;
   
       const newBudget = parseFloat(inputEl.value);
       if (isNaN(newBudget) || newBudget < 0) {
           alert('لطفاً یک مبلغ معتبر وارد کنید.');
           return;
       }
   
       const { error } = await _supabase
           .from('team_budgets')
           .update({ budget: newBudget })
           .eq('id', teamId);
   
       if (error) {
           console.error('خطا در بروزرسانی بودجه:', error);
           alert('خطا در ارتباط با سرور برای ثبت بودجه');
           return;
       }
   
       alert('بودجه تیم با موفقیت در فضای ابری بروزرسانی شد.');
       updateBudgetDisplay();
   }
   const TEAMS_LIST = [
    { id: 'mancity', name: 'منچستر سیتی', budget: 3000 },
    { id: 'realmadrid', name: 'رئال مادرید', budget: 3000 },
    { id: 'psg', name: 'پاری سن ژرمن', budget: 3000 },
    { id: 'juventus', name: 'یوونتوس', budget: 3000 }
];
   // نمایش بودجه در بالای صفحه و بخش تنظیمات ادمین به صورت آنلاین
   async function updateBudgetDisplay() {
       const budgets = await getTeamBudgets();
   
       const currentTeamBudget = budgets[currentUser] || 0;
       const topBudgetEl = document.getElementById('userBudgetDisplay');
       if (topBudgetEl) {
           topBudgetEl.textContent = currentTeamBudget.toLocaleString('fa-IR');
       }
   
       const adminBudgetContainer = document.getElementById('adminBudgetList');
       if (adminBudgetContainer && currentUser === 'admin') {
           adminBudgetContainer.innerHTML = TEAMS_LIST.map(t => `
               <div class="budget-edit-item" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; background: rgba(255,255,255,0.05); padding: 8px 12px; border-radius: 8px;">
                   <span style="font-weight: bold; color: #fff;">${t.name}:</span>
                   <div style="display: flex; gap: 6px; align-items: center;">
                       <input type="number" id="budget_input_${t.id}" value="${budgets[t.id] || 0}" style="width: 90px; padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.2); background: rgba(0,0,0,0.4); color: #fff; text-align: center;">
                       <span style="font-size: 0.8rem; color: #8a99ad;">میلیون</span>
                       <button onclick="saveTeamBudget('${t.id}')" style="background: #22c55e; color: #fff; border: none; padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8rem;">ثبت</button>
                   </div>
               </div>
           `).join('');
       }
   }
   
   // --- INITIALIZATION ---
   document.addEventListener('DOMContentLoaded', () => {
       loadAllDataFromStorage();
       checkSession();
   });
   
   // --- DATA PERSISTENCE (LOCAL STORAGE) ---
   function loadAllDataFromStorage() {
       newsData = JSON.parse(localStorage.getItem('fvl_news')) || getInitialNews();
       standingsData = JSON.parse(localStorage.getItem('fvl_standings')) || getInitialStandings();
       historyData = JSON.parse(localStorage.getItem('fvl_history')) || ['افتتاح رسمی فصل 7 لیگ مجازی FVL.'];
       honorsData = JSON.parse(localStorage.getItem('fvl_honors')) || [];
       rulesData = JSON.parse(localStorage.getItem('fvl_rules')) || ['احترام به مربیان حریف الزامی است.', 'مهلت ارسال ترکیب تا ۲ ساعت قبل از بازی می‌باشد.'];
       statsData = JSON.parse(localStorage.getItem('fvl_stats')) || { goals: [], assists: [], cleansheets: [], cards: [] };
       transferRequests = JSON.parse(localStorage.getItem('fvl_transfer_requests')) || [];
       cupData = JSON.parse(localStorage.getItem('fvl_cup')) || cupData;
   }
   
   // --- AUTHENTICATION & SESSION MANAGEMENT ---
   function checkSession() {
       const savedUser = localStorage.getItem('fvl_logged_user');
       if (savedUser) {
           currentUser = savedUser;
           document.getElementById('loginScreen').style.display = 'none';
           setupUserEnvironment();
           
           const homeNavEl = document.querySelector('.footer-nav .nav-item');
           switchTab('homeSection', homeNavEl);
       } else {
           document.getElementById('loginScreen').style.display = 'flex';
       }
   }
   
   // سیستم ورود امن با نام کاربری و رمز عبور معتبر
   function handleLogin() {
       const userInp = document.getElementById('username').value.trim().toLowerCase();
       const passInp = document.getElementById('password').value.trim();
       const errorEl = document.getElementById('loginError');
   
       if (!userInp || !passInp) {
           errorEl.textContent = 'لطفاً نام کاربری و رمز عبور را وارد کنید!';
           errorEl.style.display = 'block';
           return;
       }
   
       const validUsers = {
           'admin': 'admin123',
           'mancity': '1234',
           'realmadrid': '1234',
           'psg': '1234',
           'juventus': '1234'
       };
   
       if (validUsers[userInp] && validUsers[userInp] === passInp) {
           currentUser = userInp;
           localStorage.setItem('fvl_logged_user', currentUser);
           errorEl.style.display = 'none';
           document.getElementById('loginScreen').style.display = 'none';
           
           setupUserEnvironment();
   
           const homeNavEl = document.querySelector('.footer-nav .nav-item');
           switchTab('homeSection', homeNavEl);
       } else {
           errorEl.textContent = 'نام کاربری یا رمز عبور اشتباه است!';
           errorEl.style.display = 'block';
       }
   }
   
   async function setupUserEnvironment() {
       const isAdmin = (currentUser === 'admin');
       
       document.body.setAttribute('data-theme', isAdmin ? 'admin' : currentUser);
       
       const teamObj = TEAMS_LIST.find(t => t.id === currentUser);
       const teamName = teamObj ? teamObj.name : (isAdmin ? 'مدیریت کل لیگ' : currentUser);
       
       const welcomeEl = document.getElementById('welcomeText');
       if (welcomeEl) welcomeEl.textContent = `تیم ${teamName}`;
   
       const adminElements = document.querySelectorAll('.admin-only');
       adminElements.forEach(el => {
           el.style.display = isAdmin ? 'block' : 'none';
       });
   
       loadTeamSquadAndTactics();
   
       await loadLeagueDataFromCloud();
       await checkConferenceStatus();
   
       renderNewsFeed();
       renderTransferRequests();
       updateBudgetDisplay();
   }
   
   function openLogoutModal() {
       document.getElementById('logoutModal').style.display = 'flex';
   }
   
   function closeLogoutModal() {
       document.getElementById('logoutModal').style.display = 'none';
   }
   
   function confirmLogout() {
       localStorage.removeItem('fvl_logged_user');
       currentUser = null;
       closeLogoutModal();
       document.getElementById('loginScreen').style.display = 'flex';
   }
   
   // --- NAVIGATION & TABS ---
   function switchTab(sectionId, element) {
       document.querySelectorAll('.page-section').forEach(sec => sec.classList.remove('active'));
       document.querySelectorAll('.footer-nav .nav-item').forEach(item => item.classList.remove('active'));
   
       const targetSection = document.getElementById(sectionId);
       if (targetSection) targetSection.classList.add('active');
       if (element) element.classList.add('active');
   
       if (sectionId === 'squadSection') {
           loadTeamSquadAndTactics();
       }
   }
   
   function switchLeagueSubTab(subId, element) {
       document.querySelectorAll('.league-sub-content').forEach(sub => sub.classList.remove('active'));
       document.querySelectorAll('.subnav-btn').forEach(btn => btn.classList.remove('active'));
   
       const targetSub = document.getElementById(subId);
       if (targetSub) targetSub.classList.add('active');
       if (element) element.classList.add('active');
   
       if (subId === 'fixturesSubTab') {
           renderFixtures();
       }
   }
   
   // ==========================================================================
   // MODULE: SQUAD & TACTICS MANAGEMENT
   // ==========================================================================
   function showImagePreview(imageData, previewId, placeholderId, resetBtnId) {
       const preview = document.getElementById(previewId);
       const placeholder = document.getElementById(placeholderId);
       const resetBtn = document.getElementById(resetBtnId);
   
       if (preview && placeholder && resetBtn) {
           preview.src = imageData;
           preview.style.display = 'block';
           placeholder.style.display = 'none';
           resetBtn.style.display = 'inline-block';
       }
   }
   
   async function resetImageUpload(inputId, previewId, placeholderId, resetBtnId) {
       const selectedTeam = getActiveSquadTeam();
       const imageType = previewId.includes('squad') ? 'squad' : 'tactic';
       const urlField = imageType === 'squad' ? 'squad_url' : 'tactic_url';
   
       const { error: dbError } = await _supabase
           .from('team_squads')
           .update({ [urlField]: null })
           .eq('team_id', selectedTeam);
   
       if (dbError) {
           console.error('خطا در پاکسازی دیتابیس:', dbError);
           return;
       }
   
       resetImageUI(inputId, previewId, placeholderId, resetBtnId);
       alert('تصویر مورد نظر با موفقیت حذف شد.');
   }
   
   function resetImageUI(inputId, previewId, placeholderId, resetBtnId) {
       const input = document.getElementById(inputId);
       const preview = document.getElementById(previewId);
       const placeholder = document.getElementById(placeholderId);
       const resetBtn = document.getElementById(resetBtnId);
   
       if (input) input.value = '';
       if (preview) { preview.src = ''; preview.style.display = 'none'; }
       if (placeholder) placeholder.style.display = 'flex';
       if (resetBtn) resetBtn.style.display = 'none';
   }
   
   function getActiveSquadTeam() {
       const teamSelect = document.getElementById('adminSquadTeamSelect');
       if (currentUser === 'admin' && teamSelect) {
           return teamSelect.value;
       }
       return currentUser || 'guest';
   }
   
   async function loadTeamSquadAndTactics() {
       setupAdminSquadSelector();
       const activeTeam = getActiveSquadTeam();
   
       resetImageUI('squadImageInput', 'squadPreview', 'squadPlaceholder', 'squadResetBtn');
       resetImageUI('tacticImageInput', 'tacticPreview', 'tacticPlaceholder', 'tacticResetBtn');
   
       const { data, error } = await _supabase
           .from('team_squads')
           .select('*')
           .eq('team_id', activeTeam)
           .maybeSingle();
   
       if (error) {
           console.error('خطا در دریافت ترکیب:', error);
           return;
       }
   
       if (data) {
           if (data.squad_url) {
               showImagePreview(data.squad_url, 'squadPreview', 'squadPlaceholder', 'squadResetBtn');
           }
           if (data.tactic_url) {
               showImagePreview(data.tactic_url, 'tacticPreview', 'tacticPlaceholder', 'tacticResetBtn');
           }
       }
   }
   
   async function handleImageUpload(event, previewId, placeholderId, resetBtnId) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        alert('لطفاً فقط یک فایل تصویری معتبر انتخاب کنید.');
        event.target.value = '';
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        alert('حجم عکس انتخابی نباید بیشتر از ۵ مگابایت باشد.');
        event.target.value = '';
        return;
    }

    const selectedTeam = getActiveSquadTeam();
    const imageType = previewId.includes('squad') ? 'squad' : 'tactic';
    const urlField = imageType === 'squad' ? 'squad_url' : 'tactic_url';
    const ext = (file.name.split('.').pop() || 'png').toLowerCase();
    const fileName = `${selectedTeam}_${imageType}_${Date.now()}.${ext}`;

    const { data, error } = await _supabase.storage
        .from('squads')
        .upload(fileName, file);

    if (error || !data?.id) {
        console.error('خطا در آپلود عکس:', error);
        alert('خطا در آپلود عکس به سرور ابری');
        return;
    }

    const { data: publicUrlData } = _supabase.storage
        .from('squads')
        .getPublicUrl(data.id);

    const imageUrl = publicUrlData.publicUrl;

    const { error: dbError } = await _supabase
        .from('team_squads')
        .upsert(
            {
                team_id: selectedTeam,
                [urlField]: imageUrl
            },
            { onConflict: 'team_id' }
        );

    if (dbError) {
        console.error('خطا در دیتابیس:', dbError);
        alert('خطا در ثبت لینک عکس در دیتابیس');
        return;
    }

    showImagePreview(imageUrl, previewId, placeholderId, resetBtnId);
    alert('عکس با موفقیت آپلود و ذخیره شد!');
}
   
   function setupAdminSquadSelector() {
       let selectorWrapper = document.getElementById('adminSquadSelectorWrapper');
       const squadContainer = document.querySelector('.squad-container');
   
       if (!squadContainer) return;
   
       if (currentUser === 'admin') {
           if (!selectorWrapper) {
               selectorWrapper = document.createElement('div');
               selectorWrapper.id = 'adminSquadSelectorWrapper';
               selectorWrapper.className = 'admin-form-block admin-only';
               selectorWrapper.style.marginBottom = '20px';
               selectorWrapper.innerHTML = `
                   <label style="font-weight: bold; margin-left: 10px;"><i class="fa-solid fa-eye"></i> مشاهده و مدیریت ترکیب تیم:</label>
                   <select id="adminSquadTeamSelect" onchange="loadTeamSquadAndTactics()" style="padding: 8px 15px; border-radius: 8px; background: rgba(0,0,0,0.3); color: #fff; border: 1px solid rgba(255,255,255,0.2);">
                       ${TEAMS_LIST.map(t => `<option value="${t.id}">${t.name}</option>`).join('')}
                   </select>
               `;
               squadContainer.insertBefore(selectorWrapper, squadContainer.firstChild);
           }
       } else if (selectorWrapper) {
           selectorWrapper.remove();
       }
   }
   
   // ==========================================================================
   // MODULE: TRANSFERS & REQUESTS
   // ==========================================================================
   function isUserAdmin() {
       const user = currentUser || localStorage.getItem('fvl_logged_user') || '';
       return user.toLowerCase() === 'admin';
   }
   
   async function submitTransferRequest(type) {
       const user = currentUser || localStorage.getItem('fvl_logged_user') || 'کاربر';
       let playerName = '';
       let price = '';
       let typeLabel = '';
       let targetTeam = '';
   
       if (type === 'buy') {
           playerName = document.getElementById('buyPlayerName').value.trim();
           typeLabel = 'خرید عمومی';
           if (!playerName) { alert('لطفاً نام بازیکن را وارد کنید.'); return; }
       } else if (type === 'sell') {
           playerName = document.getElementById('sellPlayerName').value.trim();
           typeLabel = 'فروش';
           if (!playerName) { alert('لطفاً نام بازیکن را وارد کنید.'); return; }
       } else if (type === 'direct') {
           targetTeam = document.getElementById('directTargetTeam').value;
           playerName = document.getElementById('directPlayerName').value.trim();
           price = document.getElementById('directPrice').value.trim();
           typeLabel = 'درخواست به مربی';
           
           if (!targetTeam) { alert('لطفاً تیم مقصد را انتخاب کنید.'); return; }
           if (!playerName || !price) { alert('لطفاً نام بازیکن و قیمت پیشنهادی را وارد کنید.'); return; }
       }
   
       const newRequest = {
           id: Date.now(),
           team: user,
           targetTeam: targetTeam,
           type: type,
           typelabel: typeLabel,
           playername: playerName,
           price: price ? price + ' میلیون' : '',
           status: 'pending',
           date: new Date().toLocaleDateString('fa-IR')
       };
   
       const { error } = await _supabase
           .from('transfer_requests')
           .insert([newRequest]);
   
       if (error) {
           console.error('خطا در ثبت درخواست:', error);
           alert('خطا در ارتباط با سرور ثبت درخواست');
           return;
       }
   
       if (type === 'buy') document.getElementById('buyPlayerName').value = '';
       if (type === 'sell') document.getElementById('sellPlayerName').value = '';
       if (type === 'direct') {
           document.getElementById('directTargetTeam').value = '';
           document.getElementById('directPlayerName').value = '';
           document.getElementById('directPrice').value = '';
       }
   
       fetchAndRenderTransferRequests();
   }
   
   async function fetchAndRenderTransferRequests() {
       const { data, error } = await _supabase
           .from('transfer_requests')
           .select('*')
           .order('id', { ascending: false });
   
       if (error) {
           console.error('خطا در خواندن درخواست‌ها:', error);
           return;
       }
   
       transferRequests = data || [];
       renderTransferRequestsUI();
   }
   
   function renderTransferRequestsUI() {
    const container = document.getElementById('requestsList');
    if (!container) return;

    container.innerHTML = '';
    const isAdmin = isUserAdmin();

    // ۱. همه کاربران (همه تیم‌ها و ادمین) می‌توانند درخواست‌ها را ببینند
    const visibleRequests = transferRequests;

    if (visibleRequests.length === 0) {
        container.innerHTML = '<p class="empty-inbox-msg">هیچ درخواستی در صندوق شما موجود نیست.</p>';
        return;
    }

    visibleRequests.forEach(req => {
        const item = document.createElement('div');
        item.className = `request-item type-${req.type}`;

        let messageText = '';
        let targetTeamObj = TEAMS_LIST.find(t => t.id === req.targetTeam);
        let targetTeamName = targetTeamObj ? targetTeamObj.name : req.targetTeam;

        if (req.type === 'buy') {
            messageText = `تیم <strong>${req.team}</strong> درخواست خرید عمومی برای <strong>${req.playername}</strong> ثبت کرده است.`;
        } else if (req.type === 'sell') {
            messageText = `تیم <strong>${req.team}</strong> درخواست فروش برای <strong>${req.playername}</strong> ثبت کرده است.`;
        } else if (req.type === 'direct') {
            messageText = `پیشنهاد مستقیم از تیم <strong>${req.team}</strong> به تیم <strong>${targetTeamName}</strong> برای بازیکن <strong>${req.playername}</strong> (${req.price}).`;
        }

        let actionsHtml = '';

        // ۲. فقط ادمین یا مربی تیم مقصد (گیرنده درخواست) اجازه تایید یا رد دارند
        const canApproveOrReject = isAdmin || (req.type === 'direct' && currentUser === req.targetTeam);

        if (canApproveOrReject) {
            if (req.status === 'pending') {
                actionsHtml = `
                    <div class="req-actions">
                        <button class="btn-status-approve" onclick="changeRequestStatus(${req.id}, 'approved')">تایید</button>
                        <button class="btn-status-reject" onclick="changeRequestStatus(${req.id}, 'rejected')">رد</button>
                        ${isAdmin ? `<button class="btn-status-delete" onclick="deleteTransferRequest(${req.id})"><i class="fa-solid fa-trash"></i></button>` : ''}
                    </div>
                `;
            } else {
                const badgeClass = req.status === 'approved' ? 'approved' : 'rejected';
                const statusText = req.status === 'approved' ? 'تایید شده' : 'رد شده';
                actionsHtml = `
                    <div class="req-actions">
                        <span class="status-badge ${badgeClass}">${statusText}</span>
                        ${isAdmin ? `<button class="btn-status-delete" onclick="deleteTransferRequest(${req.id})"><i class="fa-solid fa-trash"></i></button>` : ''}
                    </div>
                `;
            }
        } else {
            // برای سایر تیم‌ها (که نه فرستنده هستند و نه گیرنده)، فقط وضعیت نمایش داده می‌شود و دکمه‌ای ندارند
            let statusText = 'در حال بررسی';
            let badgeClass = 'pending';
            if (req.status === 'approved') { statusText = 'تایید شده'; badgeClass = 'approved'; }
            else if (req.status === 'rejected') { statusText = 'رد شده'; badgeClass = 'rejected'; }

            actionsHtml = `<span class="status-badge ${badgeClass}">${statusText}</span>`;
        }

        item.innerHTML = `
            <div class="req-info">
                <span class="req-badge badge-${req.type}">${req.typelabel}</span>
                <div style="margin-right: 10px;">
                    <div class="req-text">${messageText}</div>
                    <div class="req-meta">${req.date}</div>
                </div>
            </div>
            ${actionsHtml}
        `;

        container.appendChild(item);
    });
}
   
   function renderTransferRequests() {
       fetchAndRenderTransferRequests();
   }
   
   async function changeRequestStatus(id, newStatus) {
       const { error } = await _supabase
           .from('transfer_requests')
           .update({ status: newStatus })
           .eq('id', id);
   
       if (!error) {
           fetchAndRenderTransferRequests();
       }
   }
   
   async function deleteTransferRequest(id) {
       if (confirm('آیا از حذف این درخواست مطمئن هستید؟')) {
           const { error } = await _supabase
               .from('transfer_requests')
               .delete()
               .eq('id', id);
   
           if (!error) {
               fetchAndRenderTransferRequests();
           }
       }
   }
   
   // ==========================================================================
   // MODULE: NEWS
   // ==========================================================================
   function getInitialNews() {
       return [
           {
               id: 1,
               title: 'آغاز رسمی رقابت‌های فصل جدید FVL',
               category: 'leaguenameh',
               content: 'فصل جدید مسابقات لیگ مجازی FVL با حضور مدعیان اصلی قهرمانی رسماً کلید خورد.',
               date: '۱۴۰۴/۱۲/۱۰'
           }
       ];
   }
   
   async function saveNews() {
       const title = document.getElementById('newsTitleInput').value.trim();
       const cat = document.getElementById('newsCategorySelect').value;
       const content = document.getElementById('newsContentInput').value.trim();
       const editId = document.getElementById('editNewsId').value;
   
       if (!title || !content) return alert('لطفاً عنوان و متن خبر را تکمیل کنید.');
   
       if (editId) {
           const { error } = await _supabase
               .from('news')
               .update({ title: title, category: cat, content: content })
               .eq('id', editId);
   
           if (error) {
               console.error('خطا در ویرایش خبر:', error);
               alert('خطا در بروزرسانی خبر');
               return;
           }
       } else {
           const newNews = {
               id: Date.now(),
               title: title,
               category: cat,
               content: content,
               date: new Date().toLocaleDateString('fa-IR')
           };
   
           const { error } = await _supabase
               .from('news')
               .insert([newNews]);
   
           if (error) {
               console.error('خطا در ثبت خبر:', error);
               alert('خطا در ثبت خبر در سرور');
               return;
           }
       }
   
       cancelNewsEdit();
       renderNewsFeed();
   }
   
   function filterNews(cat, btn) {
       document.querySelectorAll('.news-tab-btn').forEach(b => b.classList.remove('active'));
       if (btn) btn.classList.add('active');
       renderNewsFeed(cat);
   }
   
   async function renderNewsFeed(categoryFilter = 'all') {
       const feed = document.getElementById('newsFeed');
       if (!feed) return;
   
       const { data, error } = await _supabase
           .from('news')
           .select('*')
           .order('id', { ascending: false });
   
       if (error) {
           console.error('خطا در خواندن اخبار:', error);
           return;
       }
   
       newsData = data || [];
   
       let filtered = newsData;
       if (categoryFilter !== 'all') {
           filtered = newsData.filter(n => n.category === categoryFilter);
       }
   
       if (filtered.length === 0) {
           feed.innerHTML = '<p class="text-muted" style="text-align:center; padding: 20px;">خبری در این دسته‌بندی یافت نشد.</p>';
           return;
       }
   
       feed.innerHTML = filtered.map(item => {
           const snippet = item.content.length > 100 ? item.content.substring(0, 100) + '...' : item.content;
   
           return `
               <div class="news-card" style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 15px; margin-bottom: 15px; border-right: 4px solid #4facfe;">
                   <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px;">
                       <span class="badge" style="background: #4facfe; color: #000; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;">${getCategoryLabel(item.category)}</span>
                       <span style="font-size: 0.75rem; color: #8a99ad;">${item.date}</span>
                   </div>
                   
                   <h3 class="news-title-link" onclick="openNewsDetail(${item.id})" style="margin-bottom: 8px; color: #fff; cursor: pointer; transition: color 0.2s;">
                       ${item.title} <i class="fa-solid fa-chevron-left" style="font-size: 0.8rem; margin-right: 5px; color: var(--accent-color);"></i>
                   </h3>
                   
                   <p style="color: #cbd5e1; font-size: 0.88rem; line-height: 1.5;">${snippet}</p>
                   
                   <div style="margin-top: 10px; display: flex; justify-content: space-between; align-items: center;">
                       <span onclick="openNewsDetail(${item.id})" style="color: var(--accent-color); font-size: 0.8rem; cursor: pointer; font-weight: bold;">
                           ادامه مطلب <i class="fa-solid fa-arrow-left"></i>
                       </span>
   
                       ${currentUser === 'admin' ? `
                           <div style="display: flex; gap: 8px;">
                               <button onclick="editNews(${item.id})" style="background: #eab308; color: #000; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">ویرایش</button>
                               <button onclick="deleteNews(${item.id})" style="background: #ef4444; color: #fff; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">حذف</button>
                           </div>
                       ` : ''}
                   </div>
               </div>
           `;
       }).join('');
   }
   
   function openNewsDetail(newsId) {
       const item = newsData.find(n => n.id === newsId);
       if (!item) return;
   
       document.getElementById('detailNewsBadge').textContent = getCategoryLabel(item.category);
       document.getElementById('detailNewsDate').textContent = item.date;
       document.getElementById('detailNewsTitle').textContent = item.title;
       document.getElementById('detailNewsContent').textContent = item.content;
   
       document.getElementById('newsListMainContainer').style.display = 'none';
       document.getElementById('singleNewsDetail').style.display = 'block';
   
       document.getElementById('newsSection').scrollTop = 0;
   }
   
   function closeNewsDetail() {
       document.getElementById('singleNewsDetail').style.display = 'none';
       document.getElementById('newsListMainContainer').style.display = 'block';
   }
   
   function getCategoryLabel(cat) {
       if (cat === 'havashi') return '🔥 حواشی';
       if (cat === 'leaguenameh') return '📜 لیگ‌نامه';
       if (cat === 'zarebin') return '🔍 زیر ذره‌بین';
       return 'خبر';
   }
   
   function editNews(id) {
       const item = newsData.find(n => n.id === id);
       if (!item) return;
   
       closeNewsDetail();
   
       document.getElementById('editNewsId').value = item.id;
       document.getElementById('newsTitleInput').value = item.title;
       document.getElementById('newsCategorySelect').value = item.category;
       document.getElementById('newsContentInput').value = item.content;
       document.getElementById('newsFormTitle').textContent = 'ویرایش خبر';
       document.getElementById('btnCancelEdit').style.display = 'inline-block';
   }
   
   function cancelNewsEdit() {
       document.getElementById('editNewsId').value = '';
       document.getElementById('newsTitleInput').value = '';
       document.getElementById('newsContentInput').value = '';
       document.getElementById('newsFormTitle').textContent = 'مدیریت اخبار (ویژه مدیریت)';
       document.getElementById('btnCancelEdit').style.display = 'none';
   }
   
   async function deleteNews(id) {
       if (confirm('آیا از حذف این خبر اطمینان دارید؟')) {
           const { error } = await _supabase
               .from('news')
               .delete()
               .eq('id', id);
   
           if (error) {
               console.error('خطا در حذف خبر:', error);
               alert('خطا در حذف خبر از سرور');
               return;
           }
   
           closeNewsDetail();
           renderNewsFeed();
       }
   }
   
   // ==========================================================================
   // MODULE: LEAGUE STANDINGS & HISTORY
   // ==========================================================================
   async function loadLeagueDataFromCloud() {
       const { data, error } = await _supabase
           .from('league_data')
           .select('*');
   
       if (error) {
           console.error('خطا در دریافت اطلاعات لیگ:', error);
           return;
       }
   
       if (data) {
           data.forEach(item => {
               if (item.key === 'standings') standingsData = item.value;
               if (item.key === 'fixtures') fixturesData = item.value;
               if (item.key === 'history') historyData = item.value;
               if (item.key === 'honors') honorsData = item.value;
               if (item.key === 'cup') cupData = item.value;
               if (item.key === 'rules') rulesData = item.value;
               if (item.key === 'stats') statsData = item.value;
           });
       }
   
       renderStandings();
       renderFixtures();
       renderHistory();
       renderHonors();
       renderCup();
       renderRules();
       renderStats();
   }
   
   async function saveLeagueDataToCloud(key, value) {
       const { error } = await _supabase
           .from('league_data')
           .upsert({ key: key, value: value }, { onConflict: 'key' });
   
       if (error) {
           console.error(`خطا در ذخیره ${key}:`, error);
           alert('خطا در ارتباط با سرور ابری');
           return false;
       }
       return true;
   }
   
   function getInitialStandings() {
       return TEAMS_LIST.map(t => ({
           id: t.id,
           name: t.name,
           played: 0, won: 0, drawn: 0, lost: 0,
           gf: 0, ga: 0, gd: 0, points: 0
       }));
   }
   
   async function renderStandings() {
       const tbody = document.getElementById('standingsTbody');
       if (!tbody) return;
   
       const { data, error } = await _supabase
           .from('standings')
           .select('*');
   
       if (error) {
           console.error('خطا در خواندن رده‌بندی:', error);
           return;
       }
   
       standingsData = data || [];
       const sorted = [...standingsData].sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf);
   
       tbody.innerHTML = sorted.map((team, idx) => `
           <tr>
               <td>${idx + 1}</td>
               <td><strong>${team.name}</strong></td>
               <td>${team.played}</td>
               <td>${team.won}</td>
               <td>${team.drawn}</td>
               <td>${team.lost}</td>
               <td>${team.gf}</td>
               <td>${team.ga}</td>
               <td>${team.gd}</td>
               <td><strong>${team.points}</strong></td>
           </tr>
       `).join('');
   }
   
   function toggleEditStandings() {
       const form = document.getElementById('standingsEditForm');
       if (!form) return;
   
       if (form.style.display === 'none') {
           const container = document.getElementById('standingsInputsContainer');
           container.innerHTML = standingsData.map(t => `
               <div class="edit-team-card">
                   <div class="edit-team-title"><i class="fa-solid fa-shield-halved"></i> ${t.name}</div>
                   <div class="edit-inputs-grid">
                       <div class="stat-input-box">
                           <span class="stat-label">بازی</span>
                           <input type="number" id="p_${t.id}" value="${t.played}" min="0" oninput="if(this.value < 0) this.value = 0;">
                       </div>
                       <div class="stat-input-box">
                           <span class="stat-label">برد</span>
                           <input type="number" id="w_${t.id}" value="${t.won}" min="0" oninput="if(this.value < 0) this.value = 0;">
                       </div>
                       <div class="stat-input-box">
                           <span class="stat-label">مساوی</span>
                           <input type="number" id="d_${t.id}" value="${t.drawn}" min="0" oninput="if(this.value < 0) this.value = 0;">
                       </div>
                       <div class="stat-input-box">
                           <span class="stat-label">باخت</span>
                           <input type="number" id="l_${t.id}" value="${t.lost}" min="0" oninput="if(this.value < 0) this.value = 0;">
                       </div>
                       <div class="stat-input-box">
                           <span class="stat-label">گل‌زده</span>
                           <input type="number" id="gf_${t.id}" value="${t.gf}" min="0" oninput="if(this.value < 0) this.value = 0;">
                       </div>
                       <div class="stat-input-box">
                           <span class="stat-label">گل‌خورده</span>
                           <input type="number" id="ga_${t.id}" value="${t.ga}" min="0" oninput="if(this.value < 0) this.value = 0;">
                       </div>
                   </div>
               </div>
           `).join('');
           form.style.display = 'block';
       } else {
           form.style.display = 'none';
       }
   }
   
   async function saveStandings() {
       for (let t of standingsData) {
           const p = parseInt(document.getElementById(`p_${t.id}`).value) || 0;
           const w = parseInt(document.getElementById(`w_${t.id}`).value) || 0;
           const d = parseInt(document.getElementById(`d_${t.id}`).value) || 0;
           const l = parseInt(document.getElementById(`l_${t.id}`).value) || 0;
           const gf = parseInt(document.getElementById(`gf_${t.id}`).value) || 0;
           const ga = parseInt(document.getElementById(`ga_${t.id}`).value) || 0;
   
           t.played = p; 
           t.won = w; 
           t.drawn = d; 
           t.lost = l;
           t.gf = gf; 
           t.ga = ga;
           t.gd = gf - ga;
           t.points = (w * 3) + d;
   
           const { error } = await _supabase
               .from('standings')
               .upsert({
                   id: t.id,
                   name: t.name,
                   played: t.played,
                   won: t.won,
                   drawn: t.drawn,
                   lost: t.lost,
                   gf: t.gf,
                   ga: t.ga,
                   gd: t.gd,
                   points: t.points
               }, { onConflict: 'id' });
   
           if (error) {
               console.error(`خطا در ذخیره تیم ${t.name}:`, error);
               alert(`خطا در ذخیره اطلاعات تیم ${t.name}`);
               return;
           }
       }
   
       renderStandings();
       toggleEditStandings();
       alert('جدول رده‌بندی با موفقیت در فضای ابری بروزرسانی شد.');
   }
   
   async function resetStandingsData() {
       if (!confirm('آیا مطمئن هستید که می‌خواهید تمام آمارهای جدول رده‌بندی را صفر و ریست کنید؟')) {
           return;
       }
   
       standingsData = TEAMS_LIST.map(t => ({
           id: t.id,
           name: t.name,
           played: 0, won: 0, drawn: 0, lost: 0,
           gf: 0, ga: 0, gd: 0, points: 0
       }));
   
       for (let t of standingsData) {
           const { error } = await _supabase
               .from('standings')
               .upsert({
                   id: t.id,
                   name: t.name,
                   played: t.played,
                   won: t.won,
                   drawn: t.drawn,
                   lost: t.lost,
                   gf: t.gf,
                   ga: t.ga,
                   gd: t.gd,
                   points: t.points
               }, { onConflict: 'id' });
   
           if (error) {
               console.error(`خطا در ریست کردن تیم ${t.name}:`, error);
               return;
           }
       }
   
       renderStandings();
       toggleEditStandings();
       alert('جدول رده‌بندی لیگ با موفقیت ریست و صفر شد.');
   }
   
   // تاریخچه با قابلیت ویرایش و حذف
   function renderHistory() {
       const feed = document.getElementById('historyFeed');
       if (!feed) return;
       
       const isAdmin = (currentUser === 'admin');
   
       if (historyData.length === 0) {
           feed.innerHTML = '<p class="text-muted" style="text-align: center; padding: 10px;">تاریخچه‌ای ثبت نشده است.</p>';
           return;
       }
   
       feed.innerHTML = historyData.map((h, i) => `
           <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.1); color: #e2e8f0;">
               <span style="flex: 1; text-align: right;">• ${h}</span>
               ${isAdmin ? `
                   <div style="display: flex; gap: 6px; margin-right: 10px;">
                       <button onclick="editHistoryItem(${i})" style="background: #eab308; color: #000; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;" title="ویرایش"><i class="fa-solid fa-pen"></i></button>
                       <button onclick="deleteHistoryItem(${i})" style="background: #ef4444; color: #fff; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;" title="حذف"><i class="fa-solid fa-trash"></i></button>
                   </div>
               ` : ''}
           </div>
       `).join('');
   }
   
   async function saveHistory() {
       const inp = document.getElementById('historyInput');
       if (!inp || !inp.value.trim()) return;
       
       historyData.unshift(inp.value.trim());
       await saveLeagueDataToCloud('history', historyData);
       
       inp.value = '';
       renderHistory();
       alert('تاریخچه با موفقیت در فضای ابری ثبت شد.');
   }
   
   async function editHistoryItem(index) {
       const item = historyData[index];
       const newText = prompt('ویرایش متن تاریخچه:', item);
       if (newText === null || !newText.trim()) return;
   
       historyData[index] = newText.trim();
       await saveLeagueDataToCloud('history', historyData);
       renderHistory();
       alert('تاریخچه با موفقیت بروزرسانی شد.');
   }
   
   async function deleteHistoryItem(index) {
       if (!confirm('آیا از حذف این مورد از تاریخچه اطمینان دارید؟')) return;
       
       historyData.splice(index, 1);
       await saveLeagueDataToCloud('history', historyData);
       renderHistory();
       alert('مورد نظر با موفقیت حذف شد.');
   }
   
   // قوانین با قابلیت ویرایش و حذف
   function renderRules() {
       const feed = document.getElementById('rulesFeed');
       if (!feed) return;
       
       const isAdmin = (currentUser === 'admin');
   
       if (rulesData.length === 0) {
           feed.innerHTML = '<p class="text-muted" style="text-align: center; padding: 10px;">قانونی ثبت نشده است.</p>';
           return;
       }
   
       feed.innerHTML = rulesData.map((r, i) => `
           <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.05); color: #e2e8f0;">
               <div style="flex: 1; text-align: right;"><strong>${i + 1}.</strong> ${r}</div>
               ${isAdmin ? `
                   <div style="display: flex; gap: 6px; margin-right: 10px;">
                       <button onclick="editRuleItem(${i})" style="background: #eab308; color: #000; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;" title="ویرایش قانون"><i class="fa-solid fa-pen"></i></button>
                       <button onclick="deleteRuleItem(${i})" style="background: #ef4444; color: #fff; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;" title="حذف قانون"><i class="fa-solid fa-trash"></i></button>
                   </div>
               ` : ''}
           </div>
       `).join('');
   }
   
   async function saveRule() {
       const inp = document.getElementById('rulesInput');
       if (!inp || !inp.value.trim()) return;
       
       rulesData.push(inp.value.trim());
       await saveLeagueDataToCloud('rules', rulesData);
       
       inp.value = '';
       renderRules();
       alert('قانون جدید با موفقیت ثبت شد.');
   }
   
   async function editRuleItem(index) {
       const item = rulesData[index];
       const newText = prompt('ویرایش متن قانون:', item);
       if (newText === null || !newText.trim()) return;
   
       rulesData[index] = newText.trim();
       await saveLeagueDataToCloud('rules', rulesData);
       renderRules();
       alert('قانون با موفقیت بروزرسانی شد.');
   }
   
   async function deleteRuleItem(index) {
       if (!confirm('آیا از حذف این قانون اطمینان دارید؟')) return;
       
       rulesData.splice(index, 1);
       await saveLeagueDataToCloud('rules', rulesData);
       renderRules();
       alert('قانون با موفقیت حذف شد.');
   }
   
   // Fixtures
   let fixturesData = JSON.parse(localStorage.getItem('fvl_fixtures')) || [
       { weekNumber: 1, matches: [] },
       { weekNumber: 2, matches: [] },
       { weekNumber: 3, matches: [] },
       { weekNumber: 4, matches: [] },
       { weekNumber: 5, matches: [] },
       { weekNumber: 6, matches: [] }
   ];
   
   function setupMatchTeamSelects() {
       const homeSelect = document.getElementById('homeTeamSelect');
       const awaySelect = document.getElementById('awayTeamSelect');
   
       if (!homeSelect || !awaySelect) return;
   
       const optionsHtml = '<option value="">انتخاب تیم...</option>' + 
           TEAMS_LIST.map(t => `<option value="${t.name}">${t.name}</option>`).join('');
   
       homeSelect.innerHTML = optionsHtml;
       awaySelect.innerHTML = optionsHtml;
   }
   
   function toggleAdminMatchForm() {
       const form = document.getElementById('adminMatchFormCard');
       if (form) {
           const isHidden = form.style.display === 'none' || form.style.display === '';
           form.style.display = isHidden ? 'block' : 'none';
           
           if (isHidden) {
               setupMatchTeamSelects();
           }
       }
   }
   
   async function addNewMatch() {
       const weekNum = parseInt(document.getElementById('matchWeekSelect').value);
       const homeTeam = document.getElementById('homeTeamSelect').value;
       const awayTeam = document.getElementById('awayTeamSelect').value;
   
       if (!homeTeam || !awayTeam) {
           alert('لطفاً هم تیم میزبان و هم تیم میهمان را انتخاب کنید.');
           return;
       }
   
       if (homeTeam === awayTeam) {
           alert('تیم میزبان و میهمان نمی‌توانند یکسان باشند!');
           return;
       }
   
       const weekObj = fixturesData.find(w => w.weekNumber === weekNum);
       if (weekObj) {
           const newMatch = {
               id: 'm_' + Date.now(),
               home: homeTeam,
               away: awayTeam,
               homeScore: '',
               awayScore: ''
           };
           weekObj.matches.push(newMatch);
           
           const success = await saveLeagueDataToCloud('fixtures', fixturesData);
           if (!success) return;
   
           document.getElementById('homeTeamSelect').value = '';
           document.getElementById('awayTeamSelect').value = '';
           
           renderFixtures();
           alert(`بازی (${homeTeam} - ${awayTeam}) با موفقیت به هفته ${weekNum} اضافه شد.`);
       }
   }
   
   async function deleteMatch(matchId) {
       if (!confirm('آیا از حذف این بازی اطمینان دارید؟')) return;
   
       fixturesData.forEach(week => {
           week.matches = week.matches.filter(m => m.id !== matchId);
       });
   
       const success = await saveLeagueDataToCloud('fixtures', fixturesData);
       if (!success) return;
   
       renderFixtures();
       alert('بازی مورد نظر با موفقیت حذف شد.');
   }
   
   function renderFixtures() {
       const container = document.getElementById('fixturesContainer');
       const adminBtn = document.getElementById('adminAddMatchBtn');
       const isAdmin = currentUser === 'admin';
   
       if (adminBtn) {
           adminBtn.style.display = isAdmin ? 'block' : 'none';
       }
   
       if (!container) return;
   
       let html = '';
   
       fixturesData.forEach(week => {
           html += `
               <div class="week-card" style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 15px; margin-bottom: 20px; border: 1px solid rgba(255,255,255,0.1);">
                   <h3 style="color: #4facfe; margin-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 5px;">
                       <i class="fa-solid fa-calendar-week"></i> هفته ${week.weekNumber}
                   </h3>
                   <div class="matches-list" style="display: flex; flex-direction: column; gap: 10px;">
           `;
   
           if (week.matches.length === 0) {
               html += `<div style="color: #888; text-align: center; font-size: 0.9rem; padding: 10px;">هنوز بازی برای این هفته تعریف نشده است.</div>`;
           } else {
               week.matches.forEach(m => {
                   html += `
                       <div class="match-item-card" style="background: rgba(0, 0, 0, 0.4); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 10px; width: 100%; box-sizing: border-box;">
                           <div class="match-teams-row" style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 6px;">
                               <div class="match-team home-team" style="flex: 1; font-weight: bold; font-size: 0.85rem; color: #fff; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                   ${m.home} <span style="font-size: 0.7rem; color: #8a99ad; font-weight: normal;">(میزبان)</span>
                               </div>
                               
                               <div class="match-score-badge" style="background: #111; padding: 4px 10px; border-radius: 6px; font-weight: bold; color: #ffd700; font-size: 0.9rem; display: flex; gap: 4px; align-items: center; border: 1px solid rgba(255, 215, 0, 0.3);">
                                   <span>${m.homeScore !== '' ? m.homeScore : '-'}</span>
                                   <span>:</span>
                                   <span>${m.awayScore !== '' ? m.awayScore : '-'}</span>
                               </div>
   
                               <div class="match-team away-team" style="flex: 1; font-weight: bold; font-size: 0.85rem; color: #fff; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                   <span style="font-size: 0.7rem; color: #8a99ad; font-weight: normal;">(میهمان)</span> ${m.away}
                               </div>
                           </div>
   
                           ${isAdmin ? `
                               <div class="admin-match-controls" style="display: flex; justify-content: space-between; align-items: center; border-top: 1px dashed rgba(255, 255, 255, 0.1); padding-top: 8px; gap: 8px; flex-wrap: wrap;">
                                   <div class="score-inputs-group" style="display: flex; align-items: center; gap: 5px;">
                                       <input type="number" id="hs_${m.id}" value="${m.homeScore}" min="0" oninput="if(this.value < 0) this.value = 0;" placeholder="0" style="width: 38px; height: 30px; text-align: center; border-radius: 6px; border: 1px solid #444; background: #222; color: #fff; font-size: 0.85rem;">
                                       <span>-</span>
                                       <input type="number" id="as_${m.id}" value="${m.awayScore}" min="0" oninput="if(this.value < 0) this.value = 0;" placeholder="0" style="width: 38px; height: 30px; text-align: center; border-radius: 6px; border: 1px solid #444; background: #222; color: #fff; font-size: 0.85rem;">
                                   </div>
                                   <div class="action-btns-group" style="display: flex; gap: 6px;">
                                       <button onclick="saveMatchResult('${m.id}')" style="background: #22c55e; color: #fff; border: none; padding: 5px 10px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: bold;">ثبت نتیجه</button>
                                       <button onclick="deleteMatch('${m.id}')" style="background: #ef4444; color: #fff; border: none; padding: 5px 10px; border-radius: 6px; cursor: pointer; font-size: 0.75rem;">حذف</button>
                                   </div>
                               </div>
                           ` : ''}
                       </div>
                   `;
               });
           }
   
           html += `
                   </div>
               </div>
           `;
       });
   
       container.innerHTML = html;
   }
   
   // ثبت نتیجه و آپدیت خودکار جدول رده‌بندی
   async function saveMatchResult(matchId) {
       const hsInput = document.getElementById(`hs_${matchId}`);
       const asInput = document.getElementById(`as_${matchId}`);
       
       if (!hsInput || !asInput) return;
   
       const hs = parseInt(hsInput.value);
       const as = parseInt(asInput.value);
   
       if (isNaN(hs) || isNaN(as) || hs < 0 || as < 0) {
           alert('لطفاً نتایج معتبری برای بازی وارد کنید.');
           return;
       }
   
       let targetMatch = null;
   
       fixturesData.forEach(week => {
           const match = week.matches.find(m => m.id === matchId);
           if (match) {
               targetMatch = match;
               match.homeScore = hs;
               match.awayScore = as;
           }
       });
   
       if (!targetMatch) {
           alert('بازی مورد نظر یافت نشد.');
           return;
       }
   
       const fixturesSaved = await saveLeagueDataToCloud('fixtures', fixturesData);
       if (!fixturesSaved) return;
   
       await recalculateAndSaveStandings();
   
       renderFixtures();
       renderStandings();
       alert('نتیجه بازی ثبت شد و جدول رده‌بندی به‌صورت خودکار به‌روزرسانی گردید!');
   }
   
   async function recalculateAndSaveStandings() {
       const statsMap = {};
       TEAMS_LIST.forEach(t => {
           statsMap[t.name] = {
               id: t.id,
               name: t.name,
               played: 0,
               won: 0,
               drawn: 0,
               lost: 0,
               gf: 0,
               ga: 0,
               gd: 0,
               points: 0
           };
       });
   
       fixturesData.forEach(week => {
           week.matches.forEach(m => {
               if (m.homeScore !== '' && m.awayScore !== '' && m.homeScore !== undefined && m.awayScore !== undefined) {
                   const hScore = parseInt(m.homeScore);
                   const aScore = parseInt(m.awayScore);
                   
                   let homeTeam = statsMap[m.home];
                   let awayTeam = statsMap[m.away];
   
                   if (homeTeam && awayTeam) {
                       homeTeam.played += 1;
                       awayTeam.played += 1;
   
                       homeTeam.gf += hScore;
                       homeTeam.ga += aScore;
                       awayTeam.gf += aScore;
                       awayTeam.ga += hScore;
   
                       if (hScore > aScore) {
                           homeTeam.won += 1;
                           homeTeam.points += 3;
                           awayTeam.lost += 1;
                       } else if (hScore < aScore) {
                           awayTeam.won += 1;
                           awayTeam.points += 3;
                           homeTeam.lost += 1;
                       } else {
                           homeTeam.drawn += 1;
                           homeTeam.points += 1;
                           awayTeam.drawn += 1;
                           awayTeam.points += 1;
                       }
                   }
               }
           });
       });
   
       for (let key in statsMap) {
           let t = statsMap[key];
           t.gd = t.gf - t.ga;
   
           const { error } = await _supabase
               .from('standings')
               .upsert({
                   id: t.id,
                   name: t.name,
                   played: t.played,
                   won: t.won,
                   drawn: t.drawn,
                   lost: t.lost,
                   gf: t.gf,
                   ga: t.ga,
                   gd: t.gd,
                   points: t.points
               }, { onConflict: 'id' });
   
           if (error) {
               console.error(`خطا در بروزرسانی خودکار جدول برای تیم ${t.name}:`, error);
           }
       }
   }
   
   // ==========================================================================
   // MODULE: HONORS & CUP & STATS
   // ==========================================================================
   function renderHonors() {
       const feed = document.getElementById('honorsFeed');
       if (!feed) return;
   
       if (honorsData.length === 0) {
           feed.innerHTML = '<p class="text-muted">افتخاری ثبت نشده است.</p>';
           return;
       }
   
       const isAdmin = (currentUser === 'admin');
   
       feed.innerHTML = honorsData.map((h, index) => `
           <div class="honor-card" style="background: rgba(255,255,255,0.05); padding: 15px; border-radius: 10px; text-align: center; display: flex; flex-direction: column; justify-content: space-between;">
               <div>
                   ${h.img ? `<img src="${h.img}" onclick="openImageModal('${h.img}', '${h.title}')" style="max-width: 100%; max-height: 120px; border-radius: 8px; margin-bottom: 10px; cursor: pointer; transition: transform 0.2s;" title="برای مشاهده تصویر کامل کلیک کنید">` : ''}
                   <h4 style="color: #facc15;">${h.title}</h4>
                   <p style="font-size: 0.85rem; color: #cbd5e1; margin-top: 5px;">${h.desc}</p>
               </div>
               
               ${isAdmin ? `
                   <div style="display: flex; justify-content: center; gap: 8px; border-top: 1px solid rgba(255,255,255,0.1); margin-top: 12px; padding-top: 10px;">
                       <button onclick="editHonorItem(${index})" style="background: #eab308; color: #000; border: none; padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: bold;" title="ویرایش افتخار"><i class="fa-solid fa-pen"></i> ویرایش</button>
                       <button onclick="deleteHonorItem(${index})" style="background: #ef4444; color: #fff; border: none; padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: bold;" title="حذف افتخار"><i class="fa-solid fa-trash"></i> حذف</button>
                   </div>
               ` : ''}
           </div>
       `).join('');
   }
   
   async function saveHonor() {
       const title = document.getElementById('honorTitleInput').value.trim();
       const desc = document.getElementById('honorDescInput').value.trim();
       const fileInp = document.getElementById('honorImageInput');
   
       if (!title) return alert('عنوان افتخار را وارد کنید.');
   
       const addHonor = async (imgData = '') => {
           honorsData.push({ title, desc, img: imgData });
           await saveLeagueDataToCloud('honors', honorsData);
           
           renderHonors();
           document.getElementById('honorTitleInput').value = '';
           document.getElementById('honorDescInput').value = '';
           if (fileInp) fileInp.value = '';
           alert('افتخار جدید ثبت شد.');
       };
   
       if (fileInp && fileInp.files[0]) {
           const reader = new FileReader();
           reader.onload = async e => await addHonor(e.target.result);
           reader.readAsDataURL(fileInp.files[0]);
       } else {
           await addHonor();
       }
   }
   
   async function editHonorItem(index) {
       const item = honorsData[index];
       if (!item) return;
   
       const newTitle = prompt('ویرایش عنوان افتخار:', item.title);
       if (newTitle === null) return;
       
       const newDesc = prompt('ویرایش توضیحات کوتاه:', item.desc);
       if (newDesc === null) return;
   
       honorsData[index].title = newTitle.trim() || item.title;
       honorsData[index].desc = newDesc.trim();
   
       await saveLeagueDataToCloud('honors', honorsData);
       renderHonors();
       alert('افتخار با موفقیت بروزرسانی شد.');
   }
   
   async function deleteHonorItem(index) {
       if (!confirm('آیا از حذف این افتخار اطمینان دارید؟')) return;
   
       honorsData.splice(index, 1);
       await saveLeagueDataToCloud('honors', honorsData);
       renderHonors();
       alert('افتخار مورد نظر با موفقیت حذف شد.');
   }
   
   function openImageModal(imgSrc, title) {
       const modal = document.getElementById('imageModal');
       const modalImg = document.getElementById('modalImageFull');
       const modalTitle = document.getElementById('modalImageTitle');
   
       if (modal && modalImg) {
           modalImg.src = imgSrc;
           modalTitle.textContent = title || '';
           modal.style.display = 'flex';
       }
   }
   
   function closeImageModal() {
       const modal = document.getElementById('imageModal');
       if (modal) {
           modal.style.display = 'none';
       }
   }
   
   function renderCup() {
       const countSelect = document.getElementById('cupTeamCountSelect');
       if (countSelect) {
           countSelect.value = cupData.teamCount || 4;
       }
       
       generateCupAdminPanel();
   
       const bracketContainer = document.getElementById('cupBracketContainer');
       if (!bracketContainer) return;
   
       const count = cupData.teamCount || 4;
       const teams = cupData.teams || [];
       const quarterWinners = cupData.quarterWinners || ['', '', '', ''];
       const semiWinners = cupData.semiWinners || ['', ''];
       const winner = cupData.winner || '؟';
   
       let bracketHtml = '';
   
       if (count === 2) {
           bracketHtml = `
               <div class="bracket-column">
                   <div class="bracket-title">فینال مستقیم</div>
                   <div class="matchup final-match">
                       <span>${teams[0] || '؟'}</span> vs <span>${teams[1] || '؟'}</span>
                   </div>
               </div>
               <div class="bracket-column">
                   <div class="bracket-title">قهرمان</div>
                   <div class="matchup trophy-match">🏆 <span>${winner}</span></div>
               </div>
           `;
       } else if (count === 4) {
           bracketHtml = `
               <div class="bracket-column">
                   <div class="bracket-title">نیمه‌نهایی (۲ مسابقه)</div>
                   <div class="matchup"><span>${teams[0] || '؟'}</span> vs <span>${teams[1] || '؟'}</span></div>
                   <div class="matchup"><span>${teams[2] || '؟'}</span> vs <span>${teams[3] || '؟'}</span></div>
               </div>
               <div class="bracket-column">
                   <div class="bracket-title">فینال</div>
                   <div class="matchup final-match">
                       <span>${semiWinners[0] || 'فینالیست ۱'}</span> vs <span>${semiWinners[1] || 'فینالیست ۲'}</span>
                   </div>
               </div>
               <div class="bracket-column">
                   <div class="bracket-title">قهرمان</div>
                   <div class="matchup trophy-match">🏆 <span>${winner}</span></div>
               </div>
           `;
       } else if (count === 8) {
           bracketHtml = `
               <div class="bracket-column">
                   <div class="bracket-title">یک‌چهارم نهایی (۴ مسابقه)</div>
                   <div class="matchup"><span>${teams[0] || '؟'}</span> - <span>${teams[1] || '؟'}</span></div>
                   <div class="matchup"><span>${teams[2] || '؟'}</span> - <span>${teams[3] || '؟'}</span></div>
                   <div class="matchup"><span>${teams[4] || '؟'}</span> - <span>${teams[5] || '؟'}</span></div>
                   <div class="matchup"><span>${teams[6] || '؟'}</span> - <span>${teams[7] || '؟'}</span></div>
               </div>
               <div class="bracket-column">
                   <div class="bracket-title">نیمه‌نهایی (۲ مسابقه)</div>
                   <div class="matchup"><span>${quarterWinners[0] || '؟'}</span> - <span>${quarterWinners[1] || '؟'}</span></div>
                   <div class="matchup"><span>${quarterWinners[2] || '؟'}</span> - <span>${quarterWinners[3] || '؟'}</span></div>
               </div>
               <div class="bracket-column">
                   <div class="bracket-title">فینال</div>
                   <div class="matchup final-match">
                       <span>${semiWinners[0] || 'فینالیست ۱'}</span> vs <span>${semiWinners[1] || 'فینالیست ۲'}</span>
                   </div>
               </div>
               <div class="bracket-column">
                   <div class="bracket-title">قهرمان</div>
                   <div class="matchup trophy-match">🏆 <span>${winner}</span></div>
               </div>
           `;
       }
   
       bracketContainer.innerHTML = bracketHtml;
   }
   
   function generateCupAdminPanel() {
       const container = document.getElementById('cupAdminConfigContainer');
       if (!container) return;
   
       const count = cupData.teamCount || 4;
       let html = '';
   
       html += `<div style="background: rgba(0,0,0,0.3); padding: 12px; border-radius: 10px;">`;
       html += `<h4 style="color: #ffd700; font-size: 0.9rem; margin-bottom: 8px;">مرحله اول: ورود اسامی ${count} تیم شرکت‌کننده</h4>`;
       html += `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px;">`;
       for (let i = 0; i < count; i++) {
           const val = (cupData.teams && cupData.teams[i]) ? cupData.teams[i] : '';
           html += `
               <div style="display: flex; align-items: center; gap: 6px;">
                   <span style="font-size: 0.8rem; width: 45px; color: #aaa;">تیم ${i + 1}:</span>
                   <input type="text" id="cupTeamName_${i}" value="${val}" placeholder="نام تیم..." oninput="updateCupTeamListFromInputs()" style="flex: 1; padding: 6px; background: rgba(0,0,0,0.5); border: 1px solid #444; color: #fff; border-radius: 6px; font-size: 0.85rem;">
               </div>
           `;
       }
       html += `</div></div>`;
   
       if (count === 8) {
           html += `<div style="background: rgba(0,0,0,0.3); padding: 12px; border-radius: 10px;">`;
           html += `<h4 style="color: #ffd700; font-size: 0.9rem; margin-bottom: 8px;">انتخاب صعودکنندگان به نیمه‌نهایی</h4>`;
           html += `<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;">`;
           
           for (let q = 0; q < 4; q++) {
               const t1 = (cupData.teams && cupData.teams[q*2]) ? cupData.teams[q*2] : `تیم ${q*2+1}`;
               const t2 = (cupData.teams && cupData.teams[q*2+1]) ? cupData.teams[q*2+1] : `تیم ${q*2+2}`;
               const currentQWinner = (cupData.quarterWinners && cupData.quarterWinners[q]) ? cupData.quarterWinners[q] : '';
   
               html += `
                   <div style="background: rgba(255,255,255,0.05); padding: 8px; border-radius: 6px;">
                       <div style="font-size: 0.75rem; color: #aaa; margin-bottom: 4px;">بازی ${q+1}: ${t1} vs ${t2}</div>
                       <select id="quarterWinner_${q}" style="width: 100%; padding: 6px; background: #222; color: #fff; border: 1px solid #444; border-radius: 6px; font-size: 0.8rem;">
                           <option value="">انتخاب برنده...</option>
                           <option value="${t1}" ${currentQWinner === t1 ? 'selected' : ''}>${t1 || 'تیم اول'}</option>
                           <option value="${t2}" ${currentQWinner === t2 ? 'selected' : ''}>${t2 || 'تیم دوم'}</option>
                       </select>
                   </div>
               `;
           }
           html += `</div></div>`;
       }
   
       if (count >= 4) {
           let semiTeamOptions = (count === 8) ? (cupData.quarterWinners || ['', '', '', '']) : (cupData.teams || ['', '', '', '']);
   
           html += `<div style="background: rgba(0,0,0,0.3); padding: 12px; border-radius: 10px;">`;
           html += `<h4 style="color: #ffd700; font-size: 0.9rem; margin-bottom: 8px;">انتخاب فینالیست‌ها</h4>`;
           html += `<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;">`;
   
           for (let s = 0; s < 2; s++) {
               const idx1 = s * 2;
               const idx2 = s * 2 + 1;
               const t1 = semiTeamOptions[idx1] || `تیم ${idx1+1}`;
               const t2 = semiTeamOptions[idx2] || `تیم ${idx2+1}`;
               const currentSemiWinner = (cupData.semiWinners && cupData.semiWinners[s]) ? cupData.semiWinners[s] : '';
   
               html += `
                   <div style="background: rgba(255,255,255,0.05); padding: 8px; border-radius: 6px;">
                       <div style="font-size: 0.75rem; color: #aaa; margin-bottom: 4px;">نیمه‌نهایی ${s+1}: ${t1} vs ${t2}</div>
                       <select id="semiWinner_${s}" style="width: 100%; padding: 6px; background: #222; color: #fff; border: 1px solid #444; border-radius: 6px; font-size: 0.8rem;">
                           <option value="">انتخاب برنده...</option>
                           <option value="${t1}" ${currentSemiWinner === t1 ? 'selected' : ''}>${t1 || 'تیم اول'}</option>
                           <option value="${t2}" ${currentSemiWinner === t2 ? 'selected' : ''}>${t2 || 'تیم دوم'}</option>
                       </select>
                   </div>
               `;
           }
           html += `</div></div>`;
       }
   
       let finalTeamOptions = (count === 2) ? (cupData.teams || ['', '']) : (cupData.semiWinners || ['', '']);
   
       html += `<div style="background: rgba(0,0,0,0.3); padding: 12px; border-radius: 10px; display: flex; align-items: center; justify-content: space-between; gap: 10px;">`;
       html += `<span style="font-size: 0.85rem; font-weight: bold; color: #2ecc71;">🏆 انتخاب قهرمان جام:</span>`;
       html += `<select id="cupWinnerSelect" style="flex: 1; padding: 6px; background: #222; color: #fff; border: 1px solid #444; border-radius: 6px; font-size: 0.85rem;">`;
       html += `<option value="">انتخاب قهرمان...</option>`;
       finalTeamOptions.forEach(ft => {
           if(ft) {
               html += `<option value="${ft}" ${cupData.winner === ft ? 'selected' : ''}>${ft}</option>`;
           }
       });
       html += `</select></div>`;
   
       container.innerHTML = html;
   }
   
   function updateCupTeamListFromInputs() {
       const count = cupData.teamCount || 4;
       let newTeams = [];
       for (let i = 0; i < count; i++) {
           const inputEl = document.getElementById(`cupTeamName_${i}`);
           newTeams.push(inputEl ? inputEl.value.trim() : '');
       }
       cupData.teams = newTeams;
   }
   
   function onCupTeamCountChange() {
       const countSelect = document.getElementById('cupTeamCountSelect');
       if (!countSelect) return;
       const count = parseInt(countSelect.value);
       
       let newTeams = [];
       for(let i=0; i<count; i++) {
           newTeams[i] = (cupData.teams && cupData.teams[i]) ? cupData.teams[i] : '';
       }
       cupData.teamCount = count;
       cupData.teams = newTeams;
       
       generateCupAdminPanel();
   }
   
   async function saveCupData() {
       const countSelect = document.getElementById('cupTeamCountSelect');
       const teamCount = parseInt(countSelect.value);
       
       let teams = [];
       for (let i = 0; i < teamCount; i++) {
           const inputVal = document.getElementById(`cupTeamName_${i}`);
           teams.push(inputVal ? inputVal.value.trim() : '');
       }
   
       let quarterWinners = [];
       if (teamCount === 8) {
           for (let q = 0; q < 4; q++) {
               const qwEl = document.getElementById(`quarterWinner_${q}`);
               quarterWinners.push(qwEl ? qwEl.value : '');
           }
       }
   
       let semiWinners = [];
       if (teamCount >= 4) {
           for (let s = 0; s < 2; s++) {
               const swEl = document.getElementById(`semiWinner_${s}`);
               semiWinners.push(swEl ? swEl.value : '');
           }
       }
   
       const winnerSelect = document.getElementById('cupWinnerSelect');
       const winner = winnerSelect ? winnerSelect.value : '';
   
       cupData = { teamCount, teams, quarterWinners, semiWinners, winner };
       
       const success = await saveLeagueDataToCloud('cup', cupData);
       if (!success) return;
       
       renderCup();
       alert('اطلاعات جام حذفی با موفقیت در فضای ابری بروزرسانی شد.');
   }
   
   async function resetCupData() {
       if (!confirm('آیا مطمئن هستید که می‌خواهید تمام اطلاعات جام حذفی را پاک کنید؟')) return;
   
       cupData = { teamCount: 4, teams: ['', '', '', ''], quarterWinners: ['', '', '', ''], semiWinners: ['', ''], winner: '' };
       const success = await saveLeagueDataToCloud('cup', cupData);
       if (!success) return;
   
       renderCup();
       alert('اطلاعات جام حذفی ریست شد.');
   }
   
   function toggleEditStats() {
       const form = document.getElementById('statsEditForm');
       if (!form) return;
   
       if (form.style.display === 'none') {
           const sel = document.getElementById('statTeamSelect');
           if (sel) sel.innerHTML = TEAMS_LIST.map(t => `<option value="${t.name}">${t.name}</option>`).join('');
           form.style.display = 'block';
       } else {
           form.style.display = 'none';
       }
   }
   
   async function addTopStat() {
       const type = document.getElementById('statTypeSelect').value;
       const player = document.getElementById('statPlayerInput').value.trim();
       const team = document.getElementById('statTeamSelect').value;
   
       if (!player) {
           alert('لطفاً نام بازیکن را وارد کنید.');
           return;
       }
   
       if (!statsData[type]) {
           statsData[type] = [];
       }
   
       if (type === 'cards') {
           const yellow = parseInt(document.getElementById('statYellowInput').value) || 0;
           const red = parseInt(document.getElementById('statRedInput').value) || 0;
   
           if (yellow <= 0 && red <= 0) {
               alert('لطفاً حداقل یک کارت زرد یا قرمز وارد کنید.');
               return;
           }
   
           statsData.cards.push({ player, team, yellow, red });
           document.getElementById('statYellowInput').value = '';
           document.getElementById('statRedInput').value = '';
       } else {
           const count = parseInt(document.getElementById('statCountInput').value) || 0;
           if (count <= 0) {
               alert('تعداد باید یک عدد مثبت باشد.');
               return;
           }
   
           statsData[type].push({ player, team, count });
           statsData[type].sort((a, b) => b.count - a.count);
           document.getElementById('statCountInput').value = '';
       }
   
       const success = await saveLeagueDataToCloud('stats', statsData);
       if (!success) return;
   
       renderStats();
       document.getElementById('statPlayerInput').value = '';
       alert('آمار جدید با موفقیت ثبت شد.');
   }
   
   function renderStats() {
       renderMiniTable('goalsTbody', 'goals', statsData.goals);
       renderMiniTable('assistsTbody', 'assists', statsData.assists);
       renderMiniTable('cleansheetsTbody', 'cleansheets', statsData.cleansheets);
       renderCardsTable();
   }
   
   function renderCardsTable() {
       const tbody = document.getElementById('cardsTbody');
       if (!tbody) return;
   
       const isAdmin = currentUser === 'admin';
       const list = statsData.cards || [];
   
       if (list.length === 0) {
           tbody.innerHTML = `<tr><td colspan="${isAdmin ? 6 : 5}" style="text-align:center; color:#888;">آماری ثبت نشده است</td></tr>`;
           return;
       }
   
       tbody.innerHTML = list.map((item, idx) => `
           <tr>
               <td>${idx + 1}</td>
               <td>${item.player}</td>
               <td>${item.team}</td>
               <td><span style="color: #facc15; font-weight: bold;">${item.yellow || 0}</span></td>
               <td><span style="color: #ef4444; font-weight: bold;">${item.red || 0}</span></td>
               ${isAdmin ? `
                   <td style="display: flex; gap: 5px; justify-content: center; align-items: center;">
                       <button onclick="editCardStatItem(${idx})" title="ویرایش کارت‌ها" style="background: #eab308; color: #000; border: none; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;">
                           <i class="fa-solid fa-pen"></i>
                       </button>
                       <button onclick="deleteStatItem('cards', ${idx})" title="حذف این رکورد" style="background: #ef4444; color: #fff; border: none; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;">
                           <i class="fa-solid fa-trash"></i>
                       </button>
                   </td>
               ` : ''}
           </tr>
       `).join('');
   }
   
   function handleStatTypeChange() {
       const type = document.getElementById('statTypeSelect').value;
       const singleContainer = document.getElementById('singleCountContainer');
       const cardContainer = document.getElementById('cardInputsContainer');
   
       if (type === 'cards') {
           if (singleContainer) singleContainer.style.display = 'none';
           if (cardContainer) cardContainer.style.display = 'flex';
       } else {
           if (singleContainer) singleContainer.style.display = 'block';
           if (cardContainer) cardContainer.style.display = 'none';
       }
   }
   
   async function editStatItem(type, index) {
       const item = statsData[type][index];
       if (!item) return;
   
       const newCount = prompt(`ویرایش مقدار برای ${item.player} (${item.team}):`, item.count);
       if (newCount === null) return;
   
       const parsedCount = parseInt(newCount);
       if (isNaN(parsedCount) || parsedCount < 0) {
           alert('لطفاً یک عدد معتبر وارد کنید.');
           return;
       }
   
       statsData[type][index].count = parsedCount;
       statsData[type].sort((a, b) => b.count - a.count);
   
       const success = await saveLeagueDataToCloud('stats', statsData);
       if (!success) return;
   
       renderStats();
       alert('آمار بازیکن با موفقیت بروزرسانی شد.');
   }
   
   async function editCardStatItem(index) {
       const item = statsData.cards[index];
       if (!item) return;
   
       const newYellow = prompt(`تعداد کارت زرد جدید برای ${item.player} (${item.team}):`, item.yellow || 0);
       if (newYellow === null) return;
   
       const newRed = prompt(`تعداد کارت قرمز جدید برای ${item.player} (${item.team}):`, item.red || 0);
       if (newRed === null) return;
   
       const parsedYellow = parseInt(newYellow);
       const parsedRed = parseInt(newRed);
   
       if (isNaN(parsedYellow) || parsedYellow < 0 || isNaN(parsedRed) || parsedRed < 0) {
           alert('لطفاً مقادیر معتبر وارد کنید.');
           return;
       }
   
       statsData.cards[index].yellow = parsedYellow;
       statsData.cards[index].red = parsedRed;
   
       const success = await saveLeagueDataToCloud('stats', statsData);
       if (!success) return;
   
       renderStats();
       alert('کارت‌های بازیکن با موفقیت بروزرسانی شد.');
   }
   
   async function deleteStatItem(type, index) {
       const item = statsData[type][index];
       if (!item) return;
   
       if (!confirm(`آیا از حذف رکورد مربوط به بازیکن "${item.player}" مطمئن هستید؟`)) return;
   
       statsData[type].splice(index, 1);
   
       const success = await saveLeagueDataToCloud('stats', statsData);
       if (!success) return;
   
       renderStats();
       alert('رکورد مورد نظر با موفقیت حذف شد.');
   }
   
   function renderMiniTable(tbodyId, type, list) {
       const tbody = document.getElementById(tbodyId);
       if (!tbody) return;
   
       const isAdmin = currentUser === 'admin';
   
       if (!list || list.length === 0) {
           tbody.innerHTML = `<tr><td colspan="${isAdmin ? 5 : 4}" style="text-align:center; color:#888;">آماری ثبت نشده است</td></tr>`;
           return;
       }
   
       tbody.innerHTML = list.map((item, idx) => `
           <tr>
               <td>${idx + 1}</td>
               <td>${item.player}</td>
               <td>${item.team}</td>
               <td><strong>${item.count}</strong></td>
               ${isAdmin ? `
                   <td style="display: flex; gap: 5px; justify-content: center; align-items: center;">
                       <button onclick="editStatItem('${type}',${idx})" title="ویرایش تعداد" style="background: #eab308; color: #000; border: none; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;">
                           <i class="fa-solid fa-pen"></i>
                       </button>
                       <button onclick="deleteStatItem('${type}',${idx})" title="حذف این رکورد" style="background: #ef4444; color: #fff; border: none; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem;">
                           <i class="fa-solid fa-trash"></i>
                       </button>
                   </td>
               ` : ''}
           </tr>
       `).join('');
   }
   
   async function resetStatsData() {
       if (!confirm('آیا مطمئن هستید که می‌خواهید تمام آمارهای ثبت‌شده در بخش بهترین‌ها را پاک کنید؟')) return;
   
       statsData = { goals: [], assists: [], cleansheets: [], cards: [] };
   
       const success = await saveLeagueDataToCloud('stats', statsData);
       if (!success) return;
   
       renderStats();
       toggleEditStats();
       alert('بخش بهترین‌ها با موفقیت ریست شد.');
   }
   
   // --- SETTINGS MODAL FUNCTIONS ---
   function openSettingsModal() {
       const modal = document.getElementById('settingsModal');
       if (modal) {
           modal.style.display = 'flex';
           updateBudgetDisplay();
       }
   }
   
   function closeSettingsModal() {
       const modal = document.getElementById('settingsModal');
       if (modal) {
           modal.style.display = 'none';
       }
   }
   
   // Conference Status
   async function checkConferenceStatus() {
       const { data } = await _supabase
           .from('league_data')
           .select('value')
           .eq('key', 'conference_active')
           .maybeSingle();
   
       const isActive = data ? data.value : false;
       const confCard = document.getElementById('conferenceCard');
       const toggleBtn = document.getElementById('toggleConfBtn');
   
       if (confCard) {
           confCard.style.display = isActive ? 'block' : 'none';
       }
   
       if (toggleBtn) {
           if (isActive) {
               toggleBtn.textContent = '🔒 بستن و غیرفعال کردن سالن کنفرانس';
               toggleBtn.style.background = '#ef4444';
           } else {
               toggleBtn.textContent = '🔓 فعال‌سازی سالن کنفرانس برای همه';
               toggleBtn.style.background = '#22c55e';
           }
       }
   }
   
   async function toggleConferenceStatus() {
       if (currentUser !== 'admin') return;
   
       const { data } = await _supabase
           .from('league_data')
           .select('value')
           .eq('key', 'conference_active')
           .maybeSingle();
   
       const currentState = data ? data.value : false;
       const newState = !currentState;
   
       const { error } = await _supabase
           .from('league_data')
           .update({ value: newState })
           .eq('key', 'conference_active');
   
       if (error) {
           alert('خطا در تغییر وضعیت کنفرانس');
           return;
       }
   
       checkConferenceStatus();
       alert(newState ? 'سالن کنفرانس برای همه مربیان فعال شد.' : 'سالن کنفرانس بسته شد.');
   }
   // تابع ذخیره و دانلود اطلاعات جام حذفی و بهترین‌ها روی گوشی ادمین
function backupLeagueDataToDevice() {
    // جمع‌آوری اطلاعات جام حذفی و آمار بهترین‌ها
    const backupData = {
        exportDate: new Date().toLocaleDateString('fa-IR'),
        cupInformation: cupData,
        topStatsInformation: statsData
    };

    // تبدیل اطلاعات به فرمت متن JSON
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
    
    // ساخت یک لینک موقت برای دانلود فایل
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `FVL_Backup_Cup_Stats_${Date.now()}.json`);
    
    // افزودن به صفحه، کلیک خودکار و سپس حذف لینک
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    alert('فایل پشتیبان اطلاعات جام حذفی و بهترین‌ها با موفقیت روی دستگاه شما دانلود شد.');
}// ==========================================================================
// EXPORT LEAGUE REPORTS TO PDF (ویژه ادمین)
// ==========================================================================
function downloadLeaguePDF() {
    if (currentUser !== 'admin') {
        alert('فقط مدیریت دسترسی به خروجی PDF دارد.');
        return;
    }

    // ۱. استخراج اطلاعات جدول رده‌بندی
    const sortedStandings = [...standingsData].sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf);
    let standingsRows = sortedStandings.map((t, i) => `
        <tr>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${i + 1}</td>
            <td style="padding: 6px; text-align: right; border: 1px solid #ddd; font-weight: bold;">${t.name}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.played}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.won}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.drawn}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.lost}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.gf}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.ga}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd;">${t.gd}</td>
            <td style="padding: 6px; text-align: center; border: 1px solid #ddd; font-weight: bold;">${t.points}</td>
        </tr>
    `).join('');

    // ۲. استخراج اطلاعات آمار برترین‌ها
    const goalsRows = (statsData.goals || []).map((item, i) => `<tr><td style="padding:4px; border:1px solid #ddd;">${i+1}</td><td style="padding:4px; border:1px solid #ddd;">${item.player}</td><td style="padding:4px; border:1px solid #ddd;">${item.team}</td><td style="padding:4px; border:1px solid #ddd; font-weight:bold;">${item.count}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;">آماری ثبت نشده</td></tr>';
    const assistsRows = (statsData.assists || []).map((item, i) => `<tr><td style="padding:4px; border:1px solid #ddd;">${i+1}</td><td style="padding:4px; border:1px solid #ddd;">${item.player}</td><td style="padding:4px; border:1px solid #ddd;">${item.team}</td><td style="padding:4px; border:1px solid #ddd; font-weight:bold;">${item.count}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;">آماری ثبت نشده</td></tr>';
    const cardsRows = (statsData.cards || []).map((item, i) => `<tr><td style="padding:4px; border:1px solid #ddd;">${i+1}</td><td style="padding:4px; border:1px solid #ddd;">${item.player}</td><td style="padding:4px; border:1px solid #ddd;">${item.team}</td><td style="padding:4px; border:1px solid #ddd; color:#eab308;">${item.yellow||0}</td><td style="padding:4px; border:1px solid #ddd; color:#ef4444;">${item.red||0}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;">آماری ثبت نشده</td></tr>';

    // ۳. استخراج اطلاعات جام حذفی
    const cupTeams = cupData.teams || [];
    const cupSemi = cupData.semiWinners || [];
    const cupWinner = cupData.winner || 'تعیین نشده';

    // ساخت یک پنجره استاندارد جهت دانلود PDF
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="fa" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>گزارش رسمی لیگ FVL</title>
            <style>
                body { font-family: Tahoma, sans-serif; padding: 20px; color: #111; direction: rtl; }
                h1, h2, h3 { text-align: center; color: #1e3a8a; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 25px; font-size: 12px; }
                th { background-color: #1e3a8a; color: white; padding: 8px; border: 1px solid #ddd; }
                .section-box { border: 1px solid #ccc; padding: 12px; border-radius: 8px; margin-bottom: 20px; background: #f9fafb; }
                .footer-note { text-align: center; font-size: 10px; color: #666; margin-top: 30px; }
            </style>
        </head>
        <body>
            <h1>🏆 گزارش رسمی لیگ مجازی FVL</h1>
            <p style="text-align:center; font-size: 12px; color: #555;">تاریخ دریافت گزارش: ${new Date().toLocaleDateString('fa-IR')}</p>

            <!-- 1. جدول رده‌بندی -->
            <h2>📊 جدول رده‌بندی لیگ</h2>
            <table>
                <thead>
                    <tr><th>رتبه</th><th>نام تیم</th><th>بازی</th><th>برد</th><th>مساوی</th><th>باخت</th><th>زد</th><th>خورده</th><th>تفاضل</th><th>امتیاز</th></tr>
                </thead>
                <tbody>${standingsRows}</tbody>
            </table>

            <!-- 2. جام حذفی -->
            <h2>🏆 وضعیت جام حذفی</h2>
            <div class="section-box">
                <p><strong>تیم‌های شرکت‌کننده:</strong> ${cupTeams.filter(Boolean).join(' - ') || 'ثبت نشده'}</p>
                <p><strong>فینالیست‌ها:</strong> ${cupSemi.filter(Boolean).join(' vs ') || 'ثبت نشده'}</p>
                <p style="font-size: 16px; color: #16a34a;"><strong>قهرمان جام حذفی:</strong> ${cupWinner}</p>
            </div>

            <!-- 3. بهترین‌ها -->
            <h2>⭐ آمار برترین‌های لیگ</h2>
            <div style="display: flex; gap: 10px;">
                <div style="flex:1;">
                    <h3>⚽ آقای گل</h3>
                    <table>
                        <thead><tr><th>#</th><th>بازیکن</th><th>تیم</th><th>گل</th></tr></thead>
                        <tbody>${goalsRows}</tbody>
                    </table>
                </div>
                <div style="flex:1;">
                    <h3>🎯 پاس گل</h3>
                    <table>
                        <thead><tr><th>#</th><th>بازیکن</th><th>تیم</th><th>پاس</th></tr></thead>
                        <tbody>${assistsRows}</tbody>
                    </table>
                </div>
            </div>

            <h3>🟨🟥 جدول کارت‌ها و انضباطی</h3>
            <table>
                <thead><tr><th>#</th><th>بازیکن</th><th>تیم</th><th>کارت زرد</th><th>کارت قرمز</th></tr></thead>
                <tbody>${cardsRows}</tbody>
            </table>

            <div class="footer-note">این گزارش به صورت خودکار از سامانه لیگ مجازی FVL استخراج شده است.</div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWindow.document.close()
}// ==========================================================================
// تابع جامع و قطعی دانلود گزارش کامل لیگ (با خواندن مستقیم از جدول سایت)
// ==========================================================================
async function downloadLeaguePDF() {
    if (currentUser !== 'admin') {
        alert('فقط مدیریت دسترسی به خروجی گزارش دارد.');
        return;
    }

    // ۱. تلاش برای خواندن آخرین اطلاعات جدول standings از Supabase
    let tableRowsHtml = '';
    const { data: realStandings, error: standingsErr } = await _supabase
        .from('standings')
        .select('*');

    if (!standingsErr && realStandings && realStandings.length > 0) {
        // مرتب‌سازی دقیق بر اساس امتیاز، تفاضل گل و گل‌زده
        const sorted = [...realStandings].sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf);
        tableRowsHtml = sorted.map((t, i) => `
            <tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'}; text-align: center;">
                <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold;">${i + 1}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right; font-weight: bold; color: #0f172a;">${t.name || '-'}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1;">${t.played || 0}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1; color: #16a34a; font-weight: bold;">${t.won || 0}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1; color: #d97706;">${t.drawn || 0}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1; color: #dc2626;">${t.lost || 0}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1;">${t.gf || 0}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1;">${t.ga || 0}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold; color: ${(t.gd || 0) >= 0 ? '#16a34a' : '#dc2626'};">${(t.gd || 0) > 0 ? '+' + t.gd : (t.gd || 0)}</td>
                <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold; font-size: 13px; background: #e2e8f0;">${t.points || 0}</td>
            </tr>
        `).join('');
    } else {
        // روش جایگزین: اگر دیتابیس ارور داد، جدول را مستقیماً از روی HTML صفحه می‌خواند تا قطعی باشد
        const DOMTbody = document.getElementById('standingsTbody');
        if (DOMTbody && DOMTbody.innerHTML.trim() !== '') {
            tableRowsHtml = DOMTbody.innerHTML;
        } else {
            tableRowsHtml = '<tr><td colspan="10" style="text-align:center; padding:10px;">اطلاعاتی در جدول رده‌بندی یافت نشد.</td></tr>';
        }
    }

    // ۲. دریافت اطلاعات سایر بخش‌ها (آمار بهترین‌ها و جام حذفی)
    await loadLeagueDataFromCloud();

    const buildMiniRows = (list, valKey) => {
        if (!list || list.length === 0) return '<tr><td colspan="4" style="text-align:center; padding:5px; color:#94a3b8;">آماری ثبت نشده است</td></tr>';
        return list.map((item, i) => `
            <tr style="text-align: center; background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                <td style="padding: 5px; border: 1px solid #cbd5e1;">${i + 1}</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; text-align: right; font-weight: bold;">${item.player}</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; color: #475569;">${item.team}</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; font-weight: bold; color: #1e40af;">${item[valKey]}</td>
            </tr>
        `).join('');
    };

    const goalsHtml = buildMiniRows(statsData.goals, 'count');
    const assistsHtml = buildMiniRows(statsData.assists, 'count');
    const cleansheetsHtml = buildMiniRows(statsData.cleansheets, 'count');

    let cardsHtml = '';
    if (!statsData.cards || statsData.cards.length === 0) {
        cardsHtml = '<tr><td colspan="5" style="text-align:center; padding:5px; color:#94a3b8;">کارتی ثبت نشده است</td></tr>';
    } else {
        cardsHtml = statsData.cards.map((item, i) => `
            <tr style="text-align: center; background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                <td style="padding: 5px; border: 1px solid #cbd5e1;">${i + 1}</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; text-align: right; font-weight: bold;">${item.player}</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; color: #475569;">${item.team}</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; font-weight: bold; color: #d97706;">${item.yellow || 0} زرد</td>
                <td style="padding: 5px; border: 1px solid #cbd5e1; font-weight: bold; color: #dc2626;">${item.red || 0} قرمز</td>
            </tr>
        `).join('');
    }

    const teams = (cupData.teams || []).filter(Boolean).join(' ، ') || 'هنوز تیم‌ها مشخص نشده‌اند';
    const semis = (cupData.semiWinners || []).filter(Boolean).join('  در مقابل  ') || 'در مرحله برگزاری';
    const winner = cupData.winner || 'هنوز مشخص نشده است 🏆';

    // ۳. ساخت فایل خروجی HTML
    const htmlContent = `
        <!DOCTYPE html>
        <html lang="fa" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>گزارش جامع لیگ FVL</title>
            <style>
                body { font-family: Tahoma, sans-serif; direction: rtl; color: #0f172a; margin: 0; padding: 15px; line-height: 1.4; background: #fff; }
                .header-card { text-align: center; border-bottom: 3px solid #1e40af; padding-bottom: 10px; margin-bottom: 15px; }
                .header-card h1 { margin: 0; color: #1e40af; font-size: 20px; }
                .header-card p { margin: 4px 0 0 0; color: #64748b; font-size: 11px; }
                .section-title { font-size: 14px; color: #1e40af; border-right: 4px solid #1e40af; padding-right: 6px; margin: 15px 0 8px 0; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 11px; }
                th { background-color: #1e40af; color: #ffffff; padding: 6px; border: 1px solid #1e40af; text-align: center; }
                .cup-box { background: #f1f5f9; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 10px; font-size: 12px; margin-bottom: 15px; }
                .grid-2 { display: flex; gap: 10px; }
                .grid-2 > div { flex: 1; }
                .footer-bar { text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 8px; margin-top: 20px; }
            </style>
        </head>
        <body>
            <div class="header-card">
                <h1>🏆 گزارش رسمی و شناسه لیگ مجازی FVL</h1>
                <p>تاریخ صدور: ${new Date().toLocaleDateString('fa-IR')} | ساعت: ${new Date().toLocaleTimeString('fa-IR', {hour: '2-digit', minute:'2-digit'})}</p>
            </div>

            <div class="section-title">📊 جدول رده‌بندی مسابقات لیگ</div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 35px;">رتبه</th>
                        <th>نام تیم</th>
                        <th style="width: 40px;">بازی</th>
                        <th style="width: 40px;">برد</th>
                        <th style="width: 40px;">مساوی</th>
                        <th style="width: 40px;">باخت</th>
                        <th style="width: 40px;">گ‌ز</th>
                        <th style="width: 40px;">گ‌خ</th>
                        <th style="width: 45px;">تفاضل</th>
                        <th style="width: 45px;">امتیاز</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRowsHtml}
                </tbody>
            </table>

            <div class="section-title">🥊 آخرین وضعیت جام حذفی</div>
            <div class="cup-box">
                <p style="margin: 3px 0;"><strong>تیم‌های شرکت‌کننده:</strong> ${teams}</p>
                <p style="margin: 3px 0;"><strong>فینالیست‌های جام:</strong> ${semis}</p>
                <p style="margin: 6px 0 0 0; font-size: 14px; color: #15803d; font-weight: bold;">🏆 قهرمان جام حذفی: ${winner}</p>
            </div>

            <div class="section-title">⭐ آمار برترین‌های فصل</div>
            <div class="grid-2">
                <div>
                    <h4 style="margin: 0 0 4px 0; font-size: 12px; color: #0f172a;">⚽ آقای گل</h4>
                    <table>
                        <thead><tr><th style="width:25px;">#</th><th>بازیکن</th><th>تیم</th><th style="width:35px;">گل</th></tr></thead>
                        <tbody>${goalsHtml}</tbody>
                    </table>
                </div>
                <div>
                    <h4 style="margin: 0 0 4px 0; font-size: 12px; color: #0f172a;">🎯 پاس گل</h4>
                    <table>
                        <thead><tr><th style="width:25px;">#</th><th>بازیکن</th><th>تیم</th><th style="width:35px;">پاس</th></tr></thead>
                        <tbody>${assistsHtml}</tbody>
                    </table>
                </div>
            </div>

            <div class="grid-2" style="margin-top: 8px;">
                <div>
                    <h4 style="margin: 0 0 4px 0; font-size: 12px; color: #0f172a;">🧤 کلین‌شیت دروازه‌بان‌ها</h4>
                    <table>
                        <thead><tr><th style="width:25px;">#</th><th>دروازه‌بان</th><th>تیم</th><th style="width:35px;">CS</th></tr></thead>
                        <tbody>${cleansheetsHtml}</tbody>
                    </table>
                </div>
                <div>
                    <h4 style="margin: 0 0 4px 0; font-size: 12px; color: #0f172a;">🟨🟥 جدول انضباطی (کارت‌ها)</h4>
                    <table>
                        <thead><tr><th style="width:25px;">#</th><th>بازیکن</th><th>تیم</th><th style="width:30px;">زرد</th><th style="width:30px;">قرمز</th></tr></thead>
                        <tbody>${cardsHtml}</tbody>
                    </table>
                </div>
            </div>

            <div class="footer-bar">
                این سند به صورت رسمی از پایگاه داده ابری سامانه لیگ مجازی FVL استخراج گردیده است.
            </div>
        </body>
        </html>
    `;

    // ۴. دانلود مستقیم فایل روی حافظه گوشی یا سیستم
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `FVL_League_Report_${Date.now()}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    alert('فایل گزارش کامل لیگ با اطلاعات دقیق و درست رده‌بندی روی دستگاه شما دانلود شد.');
}
const FULL_CHAT_MSGS_KEY = 'fvl_inline_full_chat_msgs_v1';
const FULL_CHAT_SENDER_KEY = 'fvl_inline_full_chat_sender_v1';

function getFullChatSender() {
    return (
        localStorage.getItem(FULL_CHAT_SENDER_KEY) ||
        localStorage.getItem('fvl_logged_user') ||
        'کاربر لیگ'
    );
}

function saveFullChatSender() {
    const input = document.getElementById('fullChatSenderInput');
    if (!input) return;
    const cleanName = (input.value || '').trim() || 'کاربر لیگ';
    input.value = cleanName;
    localStorage.setItem(FULL_CHAT_SENDER_KEY, cleanName);
    renderFullChatMessages();
}

function loadFullChatMessages() {
    try {
        return JSON.parse(localStorage.getItem(FULL_CHAT_MSGS_KEY) || '[]');
    } catch (e) {
        return [];
    }
}

function saveFullChatMessages(msgs) {
    localStorage.setItem(FULL_CHAT_MSGS_KEY, JSON.stringify(msgs));
}

function escapeFullChatText(str) {
    return String(str).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));
}

function openFullChatView() {
    
    const view = document.getElementById('fullLeagueChatView');
    if (!view) return;

    document.body.style.overflow = 'hidden';
    view.style.display = 'flex';

    const senderInput = document.getElementById('fullChatSenderInput');
    if (senderInput) {
        senderInput.value = getFullChatSender();
    }

    renderFullChatMessages();

    const msgInput = document.getElementById('fullChatInput');
    if (msgInput) {
        setTimeout(() => msgInput.focus(), 50);
    }
}

function closeFullChatView() {
    const view = document.getElementById('fullLeagueChatView');
    if (view) {
        view.style.display = 'none';
    }
    document.body.style.overflow = '';
}

function renderFullChatMessages() {
    const box = document.getElementById('fullChatMessagesBox');
    if (!box) return;

    const msgs = loadFullChatMessages();
    const currentSender = getFullChatSender();

    if (!msgs.length) {
        box.innerHTML = `
            <div style="text-align: center; color: #94a3b8; margin-top: 60px; font-size: 0.95rem;">
                هنوز پیامی ارسال نشده است. اولین پیام را شما بنویسید!
            </div>
        `;
        return;
    }

    box.innerHTML = msgs.map(m => {
        const isOwn = m.sender === currentSender;
        return `
            <div style="
                background: ${isOwn ? 'rgba(37, 99, 235, 0.25)' : 'rgba(30, 41, 59, 0.88)'};
                border: 1px solid ${isOwn ? 'rgba(96, 165, 250, 0.42)' : 'rgba(255, 255, 255, 0.1)'};
                border-radius: 14px;
                padding: 12px 16px;
                max-width: 78%;
                align-self: ${isOwn ? 'flex-end' : 'flex-start'};
            ">
                <div style="
                    display: flex;
                    justify-content: space-between;
                    gap: 16px;
                    font-size: 0.76rem;
                    color: #93c5fd;
                    margin-bottom: 6px;
                ">
                    <span><i class="fa-solid fa-user"></i> ${escapeFullChatText(m.sender)}</span>
                    <span style="color: #94a3b8;">${escapeFullChatText(m.time)}</span>
                </div>
                <div style="
                    font-size: 0.95rem;
                    line-height: 1.6;
                    color: #f8fafc;
                    word-break: break-word;
                ">${escapeFullChatText(m.text)}</div>
            </div>
        `;
    }).join('');

    box.scrollTop = box.scrollHeight;
}

function sendFullChatMessage(event) {
    event.preventDefault();
    const input = document.getElementById('fullChatInput');
    if (!input) return;

    const text = input.value.trim();
    if (!text) return;

    const sender = getFullChatSender();
    const time = new Date().toLocaleTimeString('fa-IR', {
        hour: '2-digit',
        minute: '2-digit'
    });

    const msgs = loadFullChatMessages();
    msgs.push({ sender, text, time });
    saveFullChatMessages(msgs);

    input.value = '';
    input.focus();
    renderFullChatMessages();
}

function clearFullChatMessages() {
    if (!confirm('همه پیام‌های این بخش چت پاک شوند؟')) return;
    localStorage.removeItem(FULL_CHAT_MSGS_KEY);
    renderFullChatMessages();
}

// اگر در تب دیگری پیام جدیدی در localStorage ذخیره شد، این نما هم خودکار به‌روز شود
window.addEventListener('storage', event => {
    if (event.key === FULL_CHAT_MSGS_KEY && document.getElementById('fullLeagueChatView')?.style.display === 'flex') {
        renderFullChatMessages();
    }
});

// بستن چت با کلید Escape
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.getElementById('fullLeagueChatView')?.style.display === 'flex') {
        closeFullChatView();
    }
});