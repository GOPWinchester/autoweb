import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { formatToman, getReservationWeeks } from './reservationModel.js';
import './RoleDashboard.css';

const roleModules = {
    manager: [
        { id: 'statistics', title: 'آمار و گزارش‌ها', icon: 'chart' },
        { id: 'users', title: 'مدیریت کاربران', icon: 'users' },
        { id: 'foods', title: 'مدیریت غذاها', icon: 'food' },
        { id: 'food-program', title: 'برنامه غذایی', icon: 'calendar' },
        { id: 'orders', title: 'مدیریت سفارش', icon: 'orders' },
        { id: 'inventory', title: 'مدیریت انبار', icon: 'warehouse' },
    ],

    warehouse: [
        { id: 'warehouse-reports', title: 'آمار و گزارش‌های انبار', icon: 'chart' },
        { id: 'goods', title: 'مدیریت کالاها', icon: 'boxes' },
        { id: 'stock-movement', title: 'ثبت ورود و خروج کالا', icon: 'exchange' },
        { id: 'supply-request', title: 'درخواست تأمین کالا', icon: 'request' },
    ],
};

const icons = {
    chart: (
        <>
            <path d="M3 3v18h18" />
            <path d="m7 14 4-4 4 3 6-7" />
        </>
    ),
    users: (
        <>
            <circle cx="9" cy="8" r="3" />
            <path d="M3 20c0-3.3 2.5-5.5 6-5.5s6 2.2 6 5.5" />
            <path d="M16 5.5a3 3 0 0 1 0 5.8M18 14c2 .8 3 2.7 3 5" />
        </>
    ),
    food: (
        <>
            <path d="M3 11h18a9 9 0 0 1-18 0Z" />
            <path d="M5 7c1-2 3-2 4 0M11 7c1-2 3-2 4 0M17 7c1-2 2-2 3 0" />
        </>
    ),
    calendar: (
        <>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M7 3v4M17 3v4M3 10h18" />
            <path d="M8 14h2M14 14h2M8 17h2" />
        </>
    ),
    orders: (
        <>
            <path d="M5 3h14v18H5z" />
            <path d="M8 8h8M8 12h8M8 16h5" />
        </>
    ),
    warehouse: (
        <>
            <path d="m3 10 9-7 9 7v11H3z" />
            <path d="M8 21v-7h8v7M3 10h18" />
        </>
    ),
    boxes: (
        <>
            <path d="m12 3 9 5-9 5-9-5 9-5Z" />
            <path d="m3 8 9 5 9-5M12 13v8" />
            <path d="m3 13 9 5 9-5" />
        </>
    ),
    exchange: (
        <>
            <path d="M7 7h14l-3-3M21 7l-3 3" />
            <path d="M17 17H3l3 3M3 17l3-3" />
        </>
    ),
    request: (
        <>
            <path d="M12 3v12M7 10l5 5 5-5" />
            <path d="M4 17v4h16v-4" />
        </>
    ),
};

const ROLE_LABELS = {
    student: 'دانشجو',
    manager: 'مدیر تغذیه',
    warehouse: 'انباردار',
};

function RoleIcon({ type }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {icons[type]}
        </svg>
    );
}

function RoleModuleWorkspace({ moduleId, title, onBack }) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [data, setData] = useState(null);
    const [days] = useState(() => getReservationWeeks().weeks.flat());

    // Form states
    const [foodForm, setFoodForm] = useState({ name: '', mealType: 'lunch', price: '' });
    const [userForm, setUserForm] = useState({
        username: '',
        password: '',
        firstName: '',
        lastName: '',
        role: 'student',
        studentNumber: '',
        walletBalance: '0',
    });
    const [programForm, setProgramForm] = useState({
        day: '',
        mealType: 'lunch',
        title: '',
        hallId: 'central',
        price: '',
        stock: '15',
    });
    const [goodForm, setGoodForm] = useState({ name: '', unit: 'کیلوگرم', quantity: '', minThreshold: '10' });
    const [moveForm, setMoveForm] = useState({ itemId: '', movementType: 'in', quantity: '', note: '' });
    const [supplyForm, setSupplyForm] = useState({ itemId: '', quantity: '', note: '' });

    const fetchModuleData = useCallback(() => {
        if (moduleId === 'statistics') return api.getManagerOverview();
        if (moduleId === 'users') return api.getUsers();
        if (moduleId === 'foods') return api.getManagerFoods();
        if (moduleId === 'food-program') return api.getManagerProgram();
        if (moduleId === 'orders') return api.getManagerOrders();
        return api.getWarehouseOverview();
    }, [moduleId]);

    const loadData = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setData(await fetchModuleData());
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [fetchModuleData]);

    useEffect(() => {
        let active = true;
        fetchModuleData()
            .then((result) => {
                if (!active) return;
                setData(result);
                setError('');
            })
            .catch((err) => {
                if (active) setError(err.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [fetchModuleData]);

    async function handleCreateFood(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        try {
            await api.createManagerFood(foodForm);
            setFoodForm({ name: '', mealType: 'lunch', price: '' });
            setSuccess('غذای جدید با موفقیت ثبت شد.');
            loadData();
        } catch (err) {
            setError(err.message);
        }
    }

    async function handleCreateUser(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        try {
            await api.createUser(userForm);
            setUserForm({
                username: '',
                password: '',
                firstName: '',
                lastName: '',
                role: 'student',
                studentNumber: '',
                walletBalance: '0',
            });
            setSuccess('کاربر جدید با موفقیت ایجاد شد.');
            loadData();
        } catch (err) {
            setError(err.message);
        }
    }

    async function handleCreateProgram(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        try {
            await api.createManagerProgram(programForm);
            setProgramForm({ day: '', mealType: 'lunch', title: '', hallId: 'central', price: '', stock: '15' });
            setSuccess('آیتم به برنامه غذایی اضافه شد.');
            loadData();
        } catch (err) {
            setError(err.message);
        }
    }

    async function handleCreateGood(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        try {
            await api.createWarehouseGood(goodForm);
            setGoodForm({ name: '', unit: 'کیلوگرم', quantity: '', minThreshold: '10' });
            setSuccess('کالای جدید به انبار اضافه شد.');
            loadData();
        } catch (err) {
            setError(err.message);
        }
    }

    async function handleStockMovement(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        try {
            await api.createStockMovement(moveForm);
            setMoveForm({ itemId: '', movementType: 'in', quantity: '', note: '' });
            setSuccess('ورود/خروج کالا ثبت و موجودی انبار به‌روزرسانی شد.');
            loadData();
        } catch (err) {
            setError(err.message);
        }
    }

    async function handleSupplyRequest(e) {
        e.preventDefault();
        setError('');
        setSuccess('');
        try {
            await api.createSupplyRequest(supplyForm);
            setSupplyForm({ itemId: '', quantity: '', note: '' });
            setSuccess('درخواست تأمین کالا ثبت شد.');
            loadData();
        } catch (err) {
            setError(err.message);
        }
    }

    return (
        <section className="role-content">
            <div className="role-panel-header">
                <div>
                    <h1>{title}</h1>
                </div>
                <button
                    type="button"
                    className="role-back-btn"
                    onClick={onBack}
                    aria-label="بازگشت به منوی اصلی"
                >
                    بازگشت
                </button>
            </div>

            {error && (
                <p className="role-alert error" role="alert">
                    {error}
                </p>
            )}
            {success && (
                <p className="role-alert success" role="status">
                    {success}
                </p>
            )}

            {loading ? (
                <div className="role-panel-card">در حال دریافت اطلاعات از سرور...</div>
            ) : (
                <>
                    {moduleId === 'statistics' && data?.stats && (
                        <div className="role-stats-grid">
                            <div className="role-stat-card">
                                <span>کل کاربران</span>
                                <strong>{new Intl.NumberFormat('fa-IR').format(data.stats.totalUsers)}</strong>
                            </div>
                            <div className="role-stat-card">
                                <span>دانشجویان</span>
                                <strong>{new Intl.NumberFormat('fa-IR').format(data.stats.totalStudents)}</strong>
                            </div>
                            <div className="role-stat-card">
                                <span>رزروهای فعال</span>
                                <strong>{new Intl.NumberFormat('fa-IR').format(data.stats.activeReservations)}</strong>
                            </div>
                            <div className="role-stat-card">
                                <span>مجموع فروش</span>
                                <strong>{formatToman(data.stats.totalRevenue)}</strong>
                            </div>
                            <div className="role-stat-card">
                                <span>کالاهای کم‌موجودی</span>
                                <strong>{new Intl.NumberFormat('fa-IR').format(data.stats.lowStockItems)}</strong>
                            </div>
                            <div className="role-stat-card">
                                <span>درخواست‌های تأمین باز</span>
                                <strong>{new Intl.NumberFormat('fa-IR').format(data.stats.pendingSupplyRequests)}</strong>
                            </div>
                        </div>
                    )}

                    {moduleId === 'users' && (
                        <div className="role-stack">
                            <form className="role-panel-card role-form" onSubmit={handleCreateUser}>
                                <h2>افزودن کاربر جدید</h2>
                                <div className="role-form-grid">
                                    <input
                                        placeholder="نام کاربری"
                                        value={userForm.username}
                                        onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                                        required
                                    />
                                    <input
                                        type="password"
                                        placeholder="رمز عبور (حداقل ۶ کاراکتر)"
                                        value={userForm.password}
                                        onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="نام"
                                        value={userForm.firstName}
                                        onChange={(e) => setUserForm({ ...userForm, firstName: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="نام خانوادگی"
                                        value={userForm.lastName}
                                        onChange={(e) => setUserForm({ ...userForm, lastName: e.target.value })}
                                    />
                                    <select
                                        value={userForm.role}
                                        onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                                    >
                                        <option value="student">دانشجو</option>
                                        <option value="manager">مدیر تغذیه</option>
                                        <option value="warehouse">انباردار</option>
                                    </select>
                                    <input
                                        placeholder="شماره دانشجویی (اختیاری)"
                                        value={userForm.studentNumber}
                                        onChange={(e) => setUserForm({ ...userForm, studentNumber: e.target.value })}
                                    />
                                </div>
                                <button type="submit" className="login-button role-submit-btn">
                                    ثبت کاربر
                                </button>
                            </form>

                            <div className="role-panel-card role-table-wrap">
                                <table className="role-table">
                                    <thead>
                                        <tr>
                                            <th>نام کاربری</th>
                                            <th>نام و نام خانوادگی</th>
                                            <th>نقش</th>
                                            <th>شماره دانشجویی</th>
                                            <th>موجودی</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(data?.users || []).map((u) => (
                                            <tr key={u.id}>
                                                <td>{u.username}</td>
                                                <td>
                                                    {u.firstName} {u.lastName}
                                                </td>
                                                <td>{ROLE_LABELS[u.role] || u.role}</td>
                                                <td>{u.studentNumber || '—'}</td>
                                                <td>{formatToman(u.walletBalance)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {moduleId === 'foods' && (
                        <div className="role-stack">
                            <form className="role-panel-card role-form" onSubmit={handleCreateFood}>
                                <h2>تعریف غذای جدید</h2>
                                <div className="role-form-grid">
                                    <input
                                        placeholder="نام غذا"
                                        value={foodForm.name}
                                        onChange={(e) => setFoodForm({ ...foodForm, name: e.target.value })}
                                        required
                                    />
                                    <select
                                        value={foodForm.mealType}
                                        onChange={(e) => setFoodForm({ ...foodForm, mealType: e.target.value })}
                                    >
                                        <option value="breakfast">صبحانه</option>
                                        <option value="lunch">ناهار</option>
                                        <option value="dinner">شام</option>
                                    </select>
                                    <input
                                        placeholder="قیمت (تومان)"
                                        inputMode="numeric"
                                        value={foodForm.price}
                                        onChange={(e) => setFoodForm({ ...foodForm, price: e.target.value })}
                                        required
                                    />
                                </div>
                                <button type="submit" className="login-button role-submit-btn">
                                    افزودن غذا
                                </button>
                            </form>

                            <div className="role-panel-card role-table-wrap">
                                <table className="role-table">
                                    <thead>
                                        <tr>
                                            <th>نام غذا</th>
                                            <th>وعده</th>
                                            <th>قیمت پایه</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(data?.foods || []).map((f) => (
                                            <tr key={f.id}>
                                                <td>{f.name}</td>
                                                <td>{f.mealTitle}</td>
                                                <td>{formatToman(f.price)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {moduleId === 'food-program' && (
                        <div className="role-stack">
                            <form className="role-panel-card role-form" onSubmit={handleCreateProgram}>
                                <h2>افزودن به برنامه غذایی</h2>
                                <div className="role-form-grid">
                                    <select
                                        value={programForm.day}
                                        onChange={(e) => setProgramForm({ ...programForm, day: e.target.value })}
                                        required
                                    >
                                        <option value="">انتخاب روز</option>
                                        {days.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.weekday}، {d.fullDate}
                                            </option>
                                        ))}
                                    </select>
                                    <select
                                        value={programForm.mealType}
                                        onChange={(e) => setProgramForm({ ...programForm, mealType: e.target.value })}
                                    >
                                        <option value="breakfast">صبحانه</option>
                                        <option value="lunch">ناهار</option>
                                        <option value="dinner">شام</option>
                                    </select>
                                    <input
                                        placeholder="عنوان غذا"
                                        value={programForm.title}
                                        onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
                                        required
                                    />
                                    <select
                                        value={programForm.hallId}
                                        onChange={(e) => setProgramForm({ ...programForm, hallId: e.target.value })}
                                    >
                                        {(data?.diningHalls || []).map((h) => (
                                            <option key={h.id} value={h.id}>
                                                {h.name}
                                            </option>
                                        ))}
                                    </select>
                                    <input
                                        placeholder="قیمت (تومان)"
                                        inputMode="numeric"
                                        value={programForm.price}
                                        onChange={(e) => setProgramForm({ ...programForm, price: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="تعداد موجودی"
                                        inputMode="numeric"
                                        value={programForm.stock}
                                        onChange={(e) => setProgramForm({ ...programForm, stock: e.target.value })}
                                        required
                                    />
                                </div>
                                <button type="submit" className="login-button role-submit-btn">
                                    ثبت در برنامه غذایی
                                </button>
                            </form>

                            <div className="role-panel-card role-table-wrap">
                                <table className="role-table">
                                    <thead>
                                        <tr>
                                            <th>تاریخ</th>
                                            <th>وعده</th>
                                            <th>غذا</th>
                                            <th>سلف</th>
                                            <th>قیمت</th>
                                            <th>موجودی</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(data?.program || []).slice(0, 24).map((p) => (
                                            <tr key={p.id}>
                                                <td>{p.day}</td>
                                                <td>{p.mealTitle}</td>
                                                <td>{p.title}</td>
                                                <td>{p.hallName}</td>
                                                <td>{formatToman(p.price)}</td>
                                                <td>{new Intl.NumberFormat('fa-IR').format(p.stock)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {moduleId === 'orders' && (
                        <div className="role-panel-card role-table-wrap">
                            {(data?.orders || []).length === 0 ? (
                                <p>هنوز سفارشی ثبت نشده است.</p>
                            ) : (
                                <table className="role-table">
                                    <thead>
                                        <tr>
                                            <th>کد</th>
                                            <th>دانشجو</th>
                                            <th>غذا</th>
                                            <th>وعده / تاریخ</th>
                                            <th>سلف</th>
                                            <th>وضعیت</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(data?.orders || []).map((o) => (
                                            <tr key={o.code}>
                                                <td>{o.code}</td>
                                                <td>{o.studentName}</td>
                                                <td>{o.foodName}</td>
                                                <td>
                                                    {o.mealDate} · {o.mealTitle}
                                                </td>
                                                <td>{o.hallName}</td>
                                                <td>{o.cancelled ? 'لغو شده' : 'رزرو شده'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    )}

                    {(moduleId === 'inventory' || moduleId === 'warehouse-reports') && data?.summary && (
                        <div className="role-stack">
                            <div className="role-stats-grid">
                                <div className="role-stat-card">
                                    <span>اقلام انبار</span>
                                    <strong>{new Intl.NumberFormat('fa-IR').format(data.summary.totalItems)}</strong>
                                </div>
                                <div className="role-stat-card">
                                    <span>اقلام کم‌موجودی</span>
                                    <strong>{new Intl.NumberFormat('fa-IR').format(data.summary.lowStockCount)}</strong>
                                </div>
                                <div className="role-stat-card">
                                    <span>تراکنش‌های اخیر</span>
                                    <strong>{new Intl.NumberFormat('fa-IR').format(data.summary.recentMovements)}</strong>
                                </div>
                                <div className="role-stat-card">
                                    <span>درخواست تأمین باز</span>
                                    <strong>{new Intl.NumberFormat('fa-IR').format(data.summary.pendingSupplyRequests)}</strong>
                                </div>
                            </div>

                            <div className="role-panel-card role-table-wrap">
                                <table className="role-table">
                                    <thead>
                                        <tr>
                                            <th>نام کالا</th>
                                            <th>موجودی فعلی</th>
                                            <th>حداقل آستانه</th>
                                            <th>وضعیت</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(data.items || []).map((item) => (
                                            <tr key={item.id}>
                                                <td>{item.name}</td>
                                                <td>
                                                    {new Intl.NumberFormat('fa-IR').format(item.quantity)} {item.unit}
                                                </td>
                                                <td>
                                                    {new Intl.NumberFormat('fa-IR').format(item.minThreshold)} {item.unit}
                                                </td>
                                                <td>{item.lowStock ? 'کمبود موجودی' : 'مطلوب'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {moduleId === 'goods' && (
                        <div className="role-stack">
                            <form className="role-panel-card role-form" onSubmit={handleCreateGood}>
                                <h2>تعریف کالای جدید</h2>
                                <div className="role-form-grid">
                                    <input
                                        placeholder="نام کالا"
                                        value={goodForm.name}
                                        onChange={(e) => setGoodForm({ ...goodForm, name: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="واحد (کیلوگرم، لیتر...)"
                                        value={goodForm.unit}
                                        onChange={(e) => setGoodForm({ ...goodForm, unit: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="موجودی اولیه"
                                        inputMode="numeric"
                                        value={goodForm.quantity}
                                        onChange={(e) => setGoodForm({ ...goodForm, quantity: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="حداقل آستانه هشدار"
                                        inputMode="numeric"
                                        value={goodForm.minThreshold}
                                        onChange={(e) => setGoodForm({ ...goodForm, minThreshold: e.target.value })}
                                        required
                                    />
                                </div>
                                <button type="submit" className="login-button role-submit-btn">
                                    ثبت کالا
                                </button>
                            </form>

                            <div className="role-panel-card role-table-wrap">
                                <table className="role-table">
                                    <thead>
                                        <tr>
                                            <th>کالا</th>
                                            <th>موجودی</th>
                                            <th>آستانه</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(data?.items || []).map((item) => (
                                            <tr key={item.id}>
                                                <td>{item.name}</td>
                                                <td>
                                                    {new Intl.NumberFormat('fa-IR').format(item.quantity)} {item.unit}
                                                </td>
                                                <td>
                                                    {new Intl.NumberFormat('fa-IR').format(item.minThreshold)} {item.unit}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {moduleId === 'stock-movement' && (
                        <div className="role-stack">
                            <form className="role-panel-card role-form" onSubmit={handleStockMovement}>
                                <h2>ثبت ورود و خروج کالا</h2>
                                <div className="role-form-grid">
                                    <select
                                        value={moveForm.itemId}
                                        onChange={(e) => setMoveForm({ ...moveForm, itemId: e.target.value })}
                                        required
                                    >
                                        <option value="">انتخاب کالا</option>
                                        {(data?.items || []).map((item) => (
                                            <option key={item.id} value={item.id}>
                                                {item.name} (موجودی: {item.quantity} {item.unit})
                                            </option>
                                        ))}
                                    </select>
                                    <select
                                        value={moveForm.movementType}
                                        onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value })}
                                    >
                                        <option value="in">ورود کالا</option>
                                        <option value="out">خروج کالا</option>
                                    </select>
                                    <input
                                        placeholder="مقدار"
                                        inputMode="numeric"
                                        value={moveForm.quantity}
                                        onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="توضیحات (اختیاری)"
                                        value={moveForm.note}
                                        onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })}
                                    />
                                </div>
                                <button type="submit" className="login-button role-submit-btn">
                                    ثبت تراکنش
                                </button>
                            </form>

                            <div className="role-panel-card role-table-wrap">
                                {(data?.movements || []).length === 0 ? (
                                    <p>هنوز تراکنشی ثبت نشده است.</p>
                                ) : (
                                    <table className="role-table">
                                        <thead>
                                            <tr>
                                                <th>کالا</th>
                                                <th>نوع</th>
                                                <th>مقدار</th>
                                                <th>توضیحات</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(data?.movements || []).map((m) => (
                                                <tr key={m.id}>
                                                    <td>{m.itemName}</td>
                                                    <td>{m.movementLabel}</td>
                                                    <td>
                                                        {new Intl.NumberFormat('fa-IR').format(m.quantity)} {m.unit}
                                                    </td>
                                                    <td>{m.note || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    )}

                    {moduleId === 'supply-request' && (
                        <div className="role-stack">
                            <form className="role-panel-card role-form" onSubmit={handleSupplyRequest}>
                                <h2>ثبت درخواست تأمین کالا</h2>
                                <div className="role-form-grid">
                                    <select
                                        value={supplyForm.itemId}
                                        onChange={(e) => setSupplyForm({ ...supplyForm, itemId: e.target.value })}
                                        required
                                    >
                                        <option value="">انتخاب کالا</option>
                                        {(data?.items || []).map((item) => (
                                            <option key={item.id} value={item.id}>
                                                {item.name} ({item.unit})
                                            </option>
                                        ))}
                                    </select>
                                    <input
                                        placeholder="مقدار درخواستی"
                                        inputMode="numeric"
                                        value={supplyForm.quantity}
                                        onChange={(e) => setSupplyForm({ ...supplyForm, quantity: e.target.value })}
                                        required
                                    />
                                    <input
                                        placeholder="توضیحات"
                                        value={supplyForm.note}
                                        onChange={(e) => setSupplyForm({ ...supplyForm, note: e.target.value })}
                                    />
                                </div>
                                <button type="submit" className="login-button role-submit-btn">
                                    ارسال درخواست تأمین
                                </button>
                            </form>

                            <div className="role-panel-card role-table-wrap">
                                {(data?.supplyRequests || []).length === 0 ? (
                                    <p>هنوز درخواست تأمینی ثبت نشده است.</p>
                                ) : (
                                    <table className="role-table">
                                        <thead>
                                            <tr>
                                                <th>کالا</th>
                                                <th>مقدار</th>
                                                <th>وضعیت</th>
                                                <th>توضیحات</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(data?.supplyRequests || []).map((s) => (
                                                <tr key={s.id}>
                                                    <td>{s.itemName}</td>
                                                    <td>
                                                        {new Intl.NumberFormat('fa-IR').format(s.quantity)} {s.unit}
                                                    </td>
                                                    <td>{s.statusLabel}</td>
                                                    <td>{s.note || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

function RoleDashboard({ role = 'manager', student = {}, onModuleSelect, onProfileClick, onLogout }) {
    const [activeModule, setActiveModule] = useState(null);
    const isManager = role === 'manager';
    const modules = roleModules[role] || [];
    const roleTitle = isManager ? 'مدیر تغذیه' : 'انباردار';
    const firstName = student.firstName || 'نام';
    const lastName = student.lastName || 'نام خانوادگی';

    const handleModuleClick = (module) => {
        setActiveModule(module);
        onModuleSelect?.(module.id);
    };

    return (
        <main className="role-dashboard">
            <header className="role-topbar">
                <div className="role-profile">
                    <button
                        type="button"
                        className="role-profile-icon"
                        onClick={onProfileClick}
                        aria-label="اطلاعات حساب کاربری"
                        title="اطلاعات حساب کاربری"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <circle cx="12" cy="8" r="4" />
                            <path d="M4 21c0-4.2 3.2-7 8-7s8 2.8 8 7" />
                        </svg>
                    </button>

                    <div className="role-user-info">
                        <span className="role-user-label">کاربر گرامی</span>
                        <span className="role-user-name">
                            {firstName} {lastName}
                        </span>
                    </div>
                </div>

                <div className="role-topbar-actions">
                    <div className="role-position">
                        <span className="role-position-label">سمت:</span>
                        <span className="role-position-value">{roleTitle}</span>
                    </div>
                    {onLogout && (
                        <button type="button" className="role-logout-btn" onClick={onLogout}>
                            خروج
                        </button>
                    )}
                </div>
            </header>

            {activeModule ? (
                <RoleModuleWorkspace
                    moduleId={activeModule.id}
                    title={activeModule.title}
                    onBack={() => setActiveModule(null)}
                />
            ) : (
                <section className="role-content">
                    <div className="role-heading">
                        <h1>{isManager ? 'مدیریت سامانه' : 'مدیریت انبار'}</h1>
                        <p>برای استفاده از خدمات، بخش موردنظر را انتخاب کنید.</p>
                    </div>

                    <div className="role-modules">
                        {modules.map((module) => (
                            <button
                                type="button"
                                className="role-module-card"
                                key={module.id}
                                onClick={() => handleModuleClick(module)}
                            >
                                <span className="role-module-icon">
                                    <RoleIcon type={module.icon} />
                                </span>

                                <span className="role-module-title">{module.title}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

            <footer className="role-footer">
                <span>سامانه اتوماسیون تغذیه</span>
                <span className="role-footer-divider">|</span>
                <span>تمامی حقوق محفوظ است.</span>
            </footer>
        </main>
    );
}

export default RoleDashboard;
