
import './RoleDashboard.css';

const roleModules = {
    manager: [
        { id: 'statistics', title: 'آمار و گزارش‌ها', icon: 'chart' },
        { id: 'users', title: 'مدیریت کاربران', icon: 'users' },
        { id: 'foods', title: 'مدیریت غذاها', icon: 'food' },
        { id: 'food-program', title: 'برنامه غذایی', icon: 'calendar' },
        { id: 'orders', title: 'مدیریت سفارش', icon: 'orders' },
        { id: 'inventory', title: 'مدیریت انبار', icon: 'warehouse' }
    ],

    warehouse: [
        { id: 'warehouse-reports', title: 'آمار و گزارش‌های انبار', icon: 'chart' },
        { id: 'goods', title: 'مدیریت کالاها', icon: 'boxes' },
        { id: 'stock-movement', title: 'ثبت ورود و خروج کالا', icon: 'exchange' },
        { id: 'supply-request', title: 'درخواست تأمین کالا', icon: 'request' }
    ]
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
    )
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

function RoleDashboard({
    role = 'manager',
    student = {},
    onModuleSelect,
    onProfileClick
}) {
    const isManager = role === 'manager';

    const modules = roleModules[role] || [];

    const roleTitle = isManager
        ? 'مدیر تغذیه'
        : 'انباردار';

    const firstName = student.firstName || 'نام';
    const lastName = student.lastName || 'نام خانوادگی';

    const handleModuleClick = (module) => {
        onModuleSelect?.(module.id);
    };

    return (
        <main className="role-dashboard">

            <header className="role-topbar">

                {/* اطلاعات کاربر در سمت راست */}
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
                        <span className="role-user-label">
                            کاربر گرامی
                        </span>
                        <span className="role-user-name">
                            {firstName} {lastName}
                        </span>
                    </div>
                </div>

                {/* عنوان سمت در سمت چپ */}
                <div className="role-position">
                    <span className="role-position-label">سمت:</span>
                    <span className="role-position-value">
                        {roleTitle}
                    </span>
                </div>

            </header>

            <section className="role-content">

                <div className="role-heading">
                    <h1>
                        {isManager ? 'مدیریت سامانه' : 'مدیریت انبار'}
                    </h1>
                    <p>
                        برای استفاده از خدمات، بخش موردنظر را انتخاب کنید.
                    </p>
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

                            <span className="role-module-title">
                                {module.title}
                            </span>
                        </button>
                    ))}
                </div>

            </section>

            <footer className="role-footer">
                <span>سامانه اتوماسیون تغذیه</span>
                <span className="role-footer-divider">|</span>
                <span>تمامی حقوق محفوظ است.</span>
            </footer>

        </main>
    );
}

export default RoleDashboard;
