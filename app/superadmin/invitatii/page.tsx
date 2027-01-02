import { WorkspaceHeader } from '@/components/ui/workspace-header'
import InvitationManager from './invitation-manager'
export default function InvitationsPage(){return <div className="dashboard-page"><WorkspaceHeader title="Invită afaceri prin email" description={<p>Proprietarul primește o prezentare BookEasy cu antet vizual, oferta aleasă și un link de înscriere valabil 24 de ore. Invitația singură nu creează contul și nu activează abonamentul.</p>} /><InvitationManager/></div>}
