import { BarChart3, Boxes, CalendarDays, ClipboardList, Receipt, Settings, Truck, Users, Warehouse } from 'lucide-react';
import { useAuth } from '@/shared/auth/AuthContext';
import { hasScreen } from '@/shared/auth/permissions';
import { branding } from '@/shared/lib/branding';
import { Link } from '@/shared/router/compat';
import { listHref } from '@/shared/router/listState';
import './home.css';

const shortcuts = [
  { key: 'dashboard', title: 'Tổng quan hệ thống', summary: 'Theo dõi chỉ số và việc cần xử lý', icon: BarChart3 },
  { key: 'orders', title: 'Đơn hàng', summary: 'Tra cứu đơn và hóa đơn', icon: ClipboardList },
  { key: 'production-plans', title: 'Kế hoạch sản xuất', summary: 'Xem sản lượng và lịch sản xuất', icon: CalendarDays },
  { key: 'warehouse-factory-requests', title: 'Nhập hàng nhà máy', summary: 'Tiếp nhận và kiểm đếm hàng', icon: Warehouse },
  { key: 'readiness', title: 'Điều phối vận tải', summary: 'Theo dõi các chuyến giao và luân chuyển', icon: Truck },
  { key: 'batches', title: 'Quản lý lô hàng', summary: 'Tra cứu tồn kho và hạn sử dụng', icon: Boxes },
  { key: 'debts', title: 'Công nợ', summary: 'Theo dõi hạn thu và thanh toán', icon: Receipt },
  { key: 'retailers', title: 'Nhà bán lẻ', summary: 'Quản lý hồ sơ và điều kiện kinh doanh', icon: Users },
  { key: 'config', title: 'Cấu hình hệ thống', summary: 'Thiết lập quy tắc vận hành', icon: Settings },
];

export function HomePage() {
  const { user } = useAuth();
  const available = shortcuts.filter(({ key }) => hasScreen(user, key));
  return <div className="portal-home">
    <section className="portal-home-welcome">
      <div><span>TRANG CHỦ FSCM</span><h1>Xin chào, {user?.name}</h1></div>
      <img src={branding.logo} alt="" />
    </section>
    <section aria-labelledby="portal-home-functions">
      <h2 id="portal-home-functions">Chức năng chính</h2>
      <div className="portal-home-shortcuts">
        {available.map(({ key, title, summary, icon: Icon }) => <Link key={key} to={listHref('/' + key)} className="portal-home-shortcut">
          <Icon size={22} aria-hidden="true" />
          <span><strong>{title}</strong><small>{summary}</small></span>
          <span aria-hidden="true">→</span>
        </Link>)}
        {!available.length && <Link to="/notifications" className="portal-home-shortcut">Thông báo</Link>}
      </div>
    </section>
  </div>;
}
