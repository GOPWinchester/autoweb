import test from 'node:test';
import assert from 'node:assert/strict';
import { createNutritionApiStore } from './devApiMiddleware.js';

test('auth, reservations, cancellation refunds, wallet topup, delegations, and RBAC work end-to-end', () => {
    const store = createNutritionApiStore(':memory:');
    try {
        // Unauthorized access blocked
        const unauth = store.handle('GET', '/api/meals/schedule/', {}, {});
        assert.equal(unauth.status, 401);

        // Login student1
        const login = store.handle('POST', '/api/auth/login/', { username: 'student1', password: '123456' });
        assert.equal(login.status, 200);
        const studentHeaders = { authorization: `Bearer ${login.data.token}` };
        assert.equal(login.data.user.walletBalance, 38000);

        // Schedule loads 2-week days and dining halls
        const schedule = store.handle('GET', '/api/meals/schedule/', {}, studentHeaders);
        assert.equal(schedule.status, 200);
        const firstDay = Object.keys(schedule.data.scheduleByDay)[0];
        assert.ok(firstDay);

        // Reserve lunch
        const reserve = store.handle(
            'POST',
            '/api/meals/reservations/',
            { mealDate: firstDay, mealType: 'lunch', foodId: 'chicken', hallId: 'central' },
            studentHeaders
        );
        assert.equal(reserve.status, 201);
        assert.equal(reserve.data.walletBalance, 20000);
        const code = reserve.data.reservation.code;

        // Cancel lunch and refund
        const cancel = store.handle('POST', `/api/meals/reservations/${code}/cancel/`, {}, studentHeaders);
        assert.equal(cancel.status, 200);
        assert.equal(cancel.data.walletBalance, 38000);

        // Wallet top-up
        const topup = store.handle('POST', '/api/wallet/topup/', { amount: 25000 }, studentHeaders);
        assert.equal(topup.status, 201);
        assert.equal(topup.data.walletBalance, 63000);

        // Meal delegation created by student1 and approved by student2
        const createDel = store.handle(
            'POST',
            '/api/delegations/',
            { date: firstDay, meal: 'ناهار', representativeNumber: '401654321' },
            studentHeaders
        );
        assert.equal(createDel.status, 201);
        const delId = createDel.data.request.id;

        // Student1 cannot approve own outgoing request
        const forbiddenApprove = store.handle(
            'PATCH',
            `/api/delegations/${delId}/`,
            { status: 'approved' },
            studentHeaders
        );
        assert.equal(forbiddenApprove.status, 403);

        // Student2 logs in and approves incoming delegation
        const login2 = store.handle('POST', '/api/auth/login/', { username: 'student2', password: '123456' });
        const student2Headers = { authorization: `Bearer ${login2.data.token}` };
        const approved = store.handle(
            'PATCH',
            `/api/delegations/${delId}/`,
            { status: 'approved' },
            student2Headers
        );
        assert.equal(approved.status, 200);
        assert.equal(approved.data.request.status, 'approved');

        // Student blocked from manager endpoints
        const blockedMgr = store.handle('GET', '/api/manager/overview/', {}, studentHeaders);
        assert.equal(blockedMgr.status, 403);

        // Manager accesses overview & adds food
        const mgrLogin = store.handle('POST', '/api/auth/login/', { username: 'manager', password: '123456' });
        const mgrHeaders = { authorization: `Bearer ${mgrLogin.data.token}` };
        const overview = store.handle('GET', '/api/manager/overview/', {}, mgrHeaders);
        assert.equal(overview.status, 200);
        assert.ok(overview.data.stats.totalUsers >= 4);

        // Warehouse logs in and records stock movement
        const whLogin = store.handle('POST', '/api/auth/login/', { username: 'warehouse', password: '123456' });
        const whHeaders = { authorization: `Bearer ${whLogin.data.token}` };
        const whOverview = store.handle('GET', '/api/warehouse/overview/', {}, whHeaders);
        assert.equal(whOverview.status, 200);
        const firstItem = whOverview.data.items[0];
        const move = store.handle(
            'POST',
            '/api/warehouse/movements/',
            { itemId: firstItem.id, movementType: 'in', quantity: 10, note: 'تحویل جدید' },
            whHeaders
        );
        assert.equal(move.status, 201);
        assert.equal(move.data.item.quantity, firstItem.quantity + 10);
    } finally {
        store.close();
    }
});
