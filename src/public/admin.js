const loginSection = document.getElementById('login-section');
const adminSection = document.getElementById('admin-section');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const recipesBody = document.getElementById('recipes-body');
const adminStatus = document.getElementById('admin-status');
const logoutBtn = document.getElementById('logout-btn');
const changePasswordForm = document.getElementById('change-password-form');
const currentPasswordInput = document.getElementById('current-password');
const newPasswordInput = document.getElementById('new-password');
const confirmPasswordInput = document.getElementById('confirm-password');
const passwordStatus = document.getElementById('password-status');
const paginationInfo = document.getElementById('pagination-info');
const paginationControls = document.getElementById('pagination-controls');

let allRecipes = [];
let currentPage = 1;
const ITEMS_PER_PAGE = 10;

function setStatus(message, isError = false) {
  adminStatus.textContent = message;
  adminStatus.className = isError ? 'mt-3 text-sm text-red-600' : 'mt-3 text-sm text-slate-600';
}

function showLogin() {
  adminSection.classList.add('hidden');
  loginSection.classList.remove('hidden');
  if (passwordStatus) {
    passwordStatus.textContent = '';
  }
}

function showAdmin() {
  loginSection.classList.add('hidden');
  adminSection.classList.remove('hidden');
}

function setPasswordStatus(message, isError = false) {
  if (!passwordStatus) return;
  passwordStatus.textContent = message;
  passwordStatus.className = isError ? 'mt-2 text-sm text-red-600' : 'mt-2 text-sm text-slate-600';
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Request failed');
  }

  return response.json();
}

function renderPagedRows() {
  const startIdx = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIdx = startIdx + ITEMS_PER_PAGE;
  const pageRecipes = allRecipes.slice(startIdx, endIdx);

  const totalPages = Math.ceil(allRecipes.length / ITEMS_PER_PAGE);
  paginationInfo.textContent = `Page ${currentPage} of ${totalPages} (showing ${pageRecipes.length} of ${allRecipes.length} recipes)`;

  renderPaginationControls(totalPages);

  recipesBody.innerHTML = pageRecipes.map((recipe) => `
    <tr class="border-b border-slate-100 last:border-b-0">
      <td class="px-4 py-3 align-top capitalize">${recipe.mood}</td>
      <td class="px-4 py-3 align-top font-medium">${recipe.name}</td>
      <td class="px-4 py-3 align-top">
        <input
          id="time-${recipe.id}"
          type="text"
          value="${recipe.time}"
          class="w-28 rounded-md border border-slate-300 px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-sky-300"
        />
      </td>
      <td class="px-4 py-3 align-top">
        <button
          data-id="${recipe.id}"
          class="save-btn rounded-md bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold hover:bg-black transition-colors"
        >
          Save
        </button>
      </td>
    </tr>
  `).join('');

  document.querySelectorAll('.save-btn').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.getAttribute('data-id');
      const input = document.getElementById(`time-${id}`);
      const newTime = input.value.trim();

      if (!newTime) {
        setStatus('Time cannot be empty.', true);
        return;
      }

      button.disabled = true;
      button.textContent = 'Saving...';

      try {
        const updated = await request(`/api/admin/recipes/${id}/time`, {
          method: 'PATCH',
          body: JSON.stringify({ time: newTime }),
        });
        input.value = updated.time;
        setStatus(`Updated: ${updated.name} -> ${updated.time}`);
      } catch (err) {
        setStatus(err.message, true);
      } finally {
        button.disabled = false;
        button.textContent = 'Save';
      }
    });
  });
}

async function loadRecipes() {
  try {
    allRecipes = await request('/api/admin/recipes');
    currentPage = 1;
    renderPagedRows();
    setStatus(`Loaded ${allRecipes.length} recipes.`);
  } catch (err) {
    if (err.message.toLowerCase().includes('unauthorized')) {
      showLogin();
      return;
    }
    setStatus(err.message, true);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.classList.add('hidden');

  const formData = new FormData(loginForm);
  const username = String(formData.get('username') || '').trim();
  const password = String(formData.get('password') || '');

  try {
    await request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    showAdmin();
    await loadRecipes();
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove('hidden');
  }
});

logoutBtn.addEventListener('click', async () => {
  try {
    await request('/api/admin/logout', { method: 'POST' });
  } catch (_) {
    // Ignore logout failures and still reset UI.
  }
  showLogin();
  recipesBody.innerHTML = '';
  setStatus('');
});

function renderPaginationControls(totalPages) {
  paginationControls.innerHTML = '';
  
  // First page link
  const firstBtn = document.createElement('button');
  firstBtn.textContent = 'First';
  firstBtn.className = 'rounded-lg border border-slate-300 px-2 py-1 text-sm font-medium hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors';
  firstBtn.disabled = currentPage === 1;
  firstBtn.addEventListener('click', () => {
    currentPage = 1;
    renderPagedRows();
  });
  paginationControls.appendChild(firstBtn);
  
  // Page numbers
  for (let i = 1; i <= totalPages; i++) {
    const pageBtn = document.createElement('button');
    pageBtn.textContent = i;
    pageBtn.className = i === currentPage 
      ? 'rounded-lg px-2 py-1 text-sm font-semibold bg-blue-600 text-white border border-blue-600 transition-colors'
      : 'rounded-lg border border-slate-300 px-2 py-1 text-sm font-medium hover:bg-slate-100 transition-colors';
    pageBtn.disabled = i === currentPage;
    pageBtn.addEventListener('click', () => {
      currentPage = i;
      renderPagedRows();
    });
    paginationControls.appendChild(pageBtn);
  }
  
  // Last page link
  const lastBtn = document.createElement('button');
  lastBtn.textContent = 'Last';
  lastBtn.className = 'rounded-lg border border-slate-300 px-2 py-1 text-sm font-medium hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors';
  lastBtn.disabled = currentPage === totalPages;
  lastBtn.addEventListener('click', () => {
    currentPage = totalPages;
    renderPagedRows();
  });
  paginationControls.appendChild(lastBtn);
}

if (changePasswordForm) {
  changePasswordForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const currentPassword = currentPasswordInput.value;
    const newPassword = newPasswordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (newPassword.length < 6) {
      setPasswordStatus('New password must be at least 6 characters.', true);
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus('New password and confirm password do not match.', true);
      return;
    }

    const submitBtn = document.getElementById('change-password-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Updating...';

    try {
      await request('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      changePasswordForm.reset();
      setPasswordStatus('Password updated successfully.');
    } catch (err) {
      setPasswordStatus(err.message, true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Update Password';
    }
  });
}

(async function bootstrap() {
  try {
    await request('/api/admin/me');
    showAdmin();
    await loadRecipes();
  } catch (_) {
    showLogin();
  }
})();
