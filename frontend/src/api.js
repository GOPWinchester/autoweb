let authToken = '';

export function setAuthToken(token) {
    authToken = token || '';
}

export function getAuthToken() {
    return authToken;
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
    const headers = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
    };
    if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
    }
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = data.error || data.detail || 'خطا در برقراری ارتباط با سرور.';
        const err = new Error(message);
        err.status = response.status;
        err.data = data;
        throw err;
    }
    return data;
}

export const api = {
    login: (payload) => apiRequest('/api/auth/login/', { method: 'POST', body: payload }),
    register: (payload) => apiRequest('/api/auth/register/', { method: 'POST', body: payload }),
    logout: () => apiRequest('/api/auth/logout/', { method: 'POST' }),
    me: () => apiRequest('/api/auth/me/'),
    getUsers: () => apiRequest('/api/auth/users/'),
    createUser: (payload) => apiRequest('/api/auth/users/', { method: 'POST', body: payload }),

    getSchedule: () => apiRequest('/api/meals/schedule/'),
    createReservation: (payload) => apiRequest('/api/meals/reservations/', { method: 'POST', body: payload }),
    cancelReservation: (code) =>
        apiRequest(`/api/meals/reservations/${encodeURIComponent(code)}/cancel/`, { method: 'POST' }),
    getHistory: () => apiRequest('/api/meals/reservations/history/'),

    getWallet: () => apiRequest('/api/wallet/'),
    topupWallet: (amount) => apiRequest('/api/wallet/topup/', { method: 'POST', body: { amount } }),

    getDelegations: () => apiRequest('/api/delegations/'),
    createDelegation: (payload) => apiRequest('/api/delegations/', { method: 'POST', body: payload }),
    updateDelegation: (id, status) =>
        apiRequest(`/api/delegations/${encodeURIComponent(id)}/`, { method: 'PATCH', body: { status } }),

    getManagerOverview: () => apiRequest('/api/manager/overview/'),
    getManagerFoods: () => apiRequest('/api/manager/foods/'),
    createManagerFood: (payload) => apiRequest('/api/manager/foods/', { method: 'POST', body: payload }),
    getManagerProgram: () => apiRequest('/api/manager/program/'),
    createManagerProgram: (payload) => apiRequest('/api/manager/program/', { method: 'POST', body: payload }),
    getManagerOrders: () => apiRequest('/api/manager/orders/'),

    getWarehouseOverview: () => apiRequest('/api/warehouse/overview/'),
    createWarehouseGood: (payload) => apiRequest('/api/warehouse/goods/', { method: 'POST', body: payload }),
    createStockMovement: (payload) => apiRequest('/api/warehouse/movements/', { method: 'POST', body: payload }),
    createSupplyRequest: (payload) => apiRequest('/api/warehouse/supply-requests/', { method: 'POST', body: payload }),
};
