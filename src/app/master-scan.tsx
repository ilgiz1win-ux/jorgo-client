import AdminScan from './admin/scan';
import { MasterAdminBridge } from '../components/master/MasterAdminBridge';

// Мастер (кардардын колдонмосунда): велосипеддин QR'ын скандап ремонт жазуу
export default function MasterScan() {
  return (
    <MasterAdminBridge>
      <AdminScan />
    </MasterAdminBridge>
  );
}
