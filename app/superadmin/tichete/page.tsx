import { WorkspaceHeader } from '@/components/ui/workspace-header'
import HelpChat from '@/components/help-chat'
export default function TichetePage(){return <div className="dashboard-page h-[calc(100dvh-132px)] lg:h-screen min-h-0 flex flex-col"><WorkspaceHeader title="Suport tehnic" description={<p>Conversații cu afacerile. Răspunde direct sau pornește de la un șablon.</p>} /><HelpChat admin/></div>}
