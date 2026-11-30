import React from 'react';
import { ConfirmHost, RouterProvider, Toasts, useRouter } from './ui/kit';
import { EntryScreen, SplitScreen } from './screens/Entry';
import { ForemanHome, ForemanRecords, ForemanSettings, SessionDetail } from './screens/foreman/Main';
import { AnalysisScreen, CaptureScreen } from './screens/foreman/Wizard';
import { LangScreen, ScriptScreen, VideoScreen } from './screens/foreman/Generate';
import { ApproveScreen, ShareScreen } from './screens/foreman/Approve';
import { WorkerApp } from './screens/worker/Worker';
import { AdminApp } from './screens/admin/Admin';
import { FixesScreen } from './screens/foreman/Actions';
import { ForemanNotices } from './screens/Notices';

/** 현재 라우트에 맞는 화면 (동시 시연에서는 칸마다 독립 라우터로 렌더) */
export function Screen() {
  const { route } = useRouter();
  const p = route.param;
  switch (route.name) {
    case 'start':
      return <EntryScreen />;
    case 'split':
      return <SplitScreen />;
    case 'f-home':
      return <ForemanHome />;
    case 'f-records':
      return <ForemanRecords key={p ?? 'all'} param={p} />;
    case 'f-settings':
      return <ForemanSettings />;
    case 'f-session':
      return <SessionDetail key={p} id={p} />;
    case 'f-capture':
      return <CaptureScreen key={p ?? 'new'} param={p} />;
    case 'f-analysis':
      return <AnalysisScreen key={p} param={p} />;
    case 'f-script':
      return <ScriptScreen key={p} param={p} />;
    case 'f-lang':
      return <LangScreen key={p} param={p} />;
    case 'f-video':
      return <VideoScreen key={p} param={p} />;
    case 'f-approve':
      return <ApproveScreen key={p} param={p} />;
    case 'f-share':
      return <ShareScreen key={p} param={p} />;
    case 'f-fixes':
      return <FixesScreen key={p ?? 'open'} param={p} />;
    case 'f-notices':
      return <ForemanNotices />;
    case 'w':
      return <WorkerApp key={p} param={p} />;
    case 'admin':
    case 'admin-sites':
    case 'admin-workers':
    case 'admin-risk':
    case 'admin-fixes':
    case 'admin-reports':
    case 'admin-notices':
      return <AdminApp page={route.name} />;
    default:
      return <EntryScreen />;
  }
}

export function App() {
  return (
    <>
      <RouterProvider initial={{ name: 'start' }} sync>
        <Screen />
      </RouterProvider>
      <Toasts />
      <ConfirmHost />
    </>
  );
}
