import { useEffect, useRef } from 'react';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdentityApi {
  initialize: (options: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

let googleScript: Promise<GoogleIdentityApi> | null = null;
let initializedClientId: string | undefined;
let receiveCredential: ((response: GoogleCredentialResponse) => void) | undefined;

function loadGoogleIdentity() {
  const identity = window.google?.accounts?.id;
  if (identity) return Promise.resolve(identity);

  googleScript ??= new Promise<GoogleIdentityApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client?hl=vi';
    script.async = true;
    const fail = () => {
      script.remove();
      reject(new Error('Không thể tải Google Identity Services.'));
    };
    script.onload = () => {
      const api = window.google?.accounts?.id;
      if (api) resolve(api);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    googleScript = null;
    throw error;
  });
  return googleScript;
}

export function GoogleSignInButton({
  clientId,
  disabled,
  onCredential,
  onError,
}: {
  clientId: string;
  disabled?: boolean;
  onCredential: (credential: string) => void;
  onError: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onCredential, onError });

  useEffect(() => {
    handlers.current = { onCredential, onError };
  }, [onCredential, onError]);

  useEffect(() => {
    let active = true;
    const handleCredential = ({ credential }: GoogleCredentialResponse) => {
      if (credential) handlers.current.onCredential(credential);
      else handlers.current.onError();
    };

    void loadGoogleIdentity()
      .then((identity) => {
        if (!active || !host.current) return;
        if (initializedClientId !== clientId) {
          identity.initialize({
            client_id: clientId,
            callback: (response) => receiveCredential?.(response),
          });
          initializedClientId = clientId;
        }
        receiveCredential = handleCredential;
        host.current.replaceChildren();
        identity.renderButton(host.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'rectangular',
          width: 368,
          locale: 'vi',
        });
      })
      .catch(() => {
        if (active) handlers.current.onError();
      });
    return () => {
      active = false;
      if (receiveCredential === handleCredential) receiveCredential = undefined;
    };
  }, [clientId]);

  return <div className="google-signin" ref={host} inert={disabled} aria-disabled={disabled} />;
}
