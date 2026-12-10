import React from 'react';
import { KeyRound } from 'lucide-react';
import { AdminUser } from '../../types';
import { DraggableResizableModal } from '../common/DraggableResizableModal';
import { DesktopWindowTitleBar } from '../common/DesktopWindowTitleBar';
import { LandingLoginPage } from '../layout/LandingLoginPage';

export interface LoginPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  admins: AdminUser[];
  needsInitialSetup?: boolean;
  onSuccess: (admin: AdminUser, password: string) => Promise<void> | void;
  onSetupInitialAdmin?: (params: {
    issuerName: string;
    role: string;
    password: string;
  }) => Promise<void>;
  onRegisterAccount?: (params: {
    email: string;
    displayName: string;
    password: string;
    roleTitle?: string;
  }) => Promise<void>;
  isOffline?: boolean;
  onOpenInstallModal?: () => void;
  isInstallable?: boolean;
}

export const LoginPortalModal: React.FC<LoginPortalModalProps> = ({
  isOpen,
  onClose,
  admins,
  needsInitialSetup = false,
  onSuccess,
  onSetupInitialAdmin,
  onRegisterAccount,
  isOffline = false,
  onOpenInstallModal,
  isInstallable = false,
}) => {
  return (
    <DraggableResizableModal
      isOpen={isOpen}
      onClose={onClose}
      modalId="modal-login-portal"
      zIndex="z-50"
      defaultWidthRatio={0.7}
      defaultHeightRatio={0.94}
      minWidth={440}
      minHeight={380}
      showControls={false}
      closeOnEsc={true}
      title="Access Portal — Sign In"
      minimizedLabel="Access Portal — Sign In"
      aria-label="Paramount Exports Sign-In Portal"
      className="bg-slate-950 rounded-xl shadow-2xl border-2 border-emerald-600/80 overflow-hidden flex flex-col"
    >
      <DesktopWindowTitleBar
        accentTone="emerald"
        folderLabel="Access Portal"
        folderTooltip="Paramount Exports User Access Portal"
        windowTitle="Paramount Exports — Sign-In"
        headerIcon={<KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />}
        onClose={onClose}
        closeTitle="Close and return to Read-Only Master Stock Sheet"
        closeAriaLabel="Close Sign-In Portal"
      />

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col">
        <LandingLoginPage
          admins={admins}
          needsInitialSetup={needsInitialSetup}
          onSuccess={onSuccess}
          onSetupInitialAdmin={onSetupInitialAdmin}
          onRegisterAccount={onRegisterAccount}
          isOffline={isOffline}
          onOpenInstallModal={onOpenInstallModal}
          isInstallable={isInstallable}
          embeddedInModal={true}
        />
      </div>
    </DraggableResizableModal>
  );
};
