import BikeRepairs from './admin/bike-repairs';
import { MasterAdminBridge } from '../components/master/MasterAdminBridge';

// Мастер (кардардын колдонмосунда): өзү жазган ремонттор
export default function MasterRepairs() {
  return (
    <MasterAdminBridge>
      <BikeRepairs />
    </MasterAdminBridge>
  );
}
