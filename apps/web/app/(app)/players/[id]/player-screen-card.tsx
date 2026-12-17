'use client';

import * as React from 'react';
import { Eye, Monitor, Square } from 'lucide-react';
import { MIN_AGENT_VERSION } from '@redcore/shared';
import { api, apiUrl, errorMessage } from '@/lib/api';
import { formatBytes, formatRelative } from '@/lib/format';
import { useToast } from '@/components/toast';
import { Badge, Button, Card, CardBody, CardHeader, InlineNotice } from '@/components/ui';

/** Le flux est pousse par l'agent toutes les ~0,5 s : sonder plus vite reduit la latence. */
const POLL_INTERVAL_MS = 250;
const ERROR_RETRY_MS = 2000;
const LEASE_RENEW_MS = 4000;
const STALL_TIMEOUT_MS = 10000;

interface ScreenFrame {
  imageBase64: string;
  mimeType: string;
  capturedAt: string;
  width: number | null;
  height: number | null;
  bytes: number;
  revision: number;
}

interface ScreenResponse {
  online: boolean;
  serverId: string | null;
  frame: ScreenFrame | null;
  frameTtlSec: number;
  revision: number;
  unchanged: boolean;
}

export interface PlayerScreenCardProps {
  playerId: string;
  playerName: string;
  online: boolean;
  agentReady?: boolean;
  className?: string;
  onChanged?: () => void | Promise<void>;
}

export function PlayerScreenCard({
  playerId,
  playerName,
  online,
  agentReady = true,
  className,
  onChanged,
}: PlayerScreenCardProps): React.ReactElement {
  const toast = useToast();
  const [watching, setWatching] = React.useState(false);
  const [screen, setScreen] = React.useState<ScreenResponse | null>(null);
  const [displayedFrame, setDisplayedFrame] = React.useState<ScreenFrame | null>(null);
  const [screenBusy, setScreenBusy] = React.useState(false);
  const [screenError, setScreenError] = React.useState<string | null>(null);
  const [screenTimedOut, setScreenTimedOut] = React.useState(false);
  const revisionRef = React.useRef(0);

  React.useEffect(() => {
    if (!watching) return undefined;
    revisionRef.current = 0;
    let cancelled = false;
    let inFlight = false;
    let pollTimer: number | null = null;

    function schedule(delay: number): void {
      if (cancelled) return;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(() => {
        pollTimer = null;
        void refresh();
      }, delay);
    }

    async function refresh(): Promise<void> {
      if (cancelled || inFlight) return;
      if (document.visibilityState !== 'visible') {
        schedule(POLL_INTERVAL_MS);
        return;
      }
      inFlight = true;
      let delay = POLL_INTERVAL_MS;
      try {
        const since = revisionRef.current;
        const response = await api<ScreenResponse>(
          `/players/${playerId}/screen${since > 0 ? `?since=${since}` : ''}`,
        );
        if (cancelled) return;
        if (!response.online) {
          setWatching(false);
          setScreen(null);
          setDisplayedFrame(null);
          setScreenError('Le joueur s’est déconnecté : observation arrêtée.');
          return;
        }
        const revision = response.revision;
        // Reponse "unchanged" : on garde l'image deja affichee sans la retransferer.
        // La revision initiale est horodatee cote API : un redemarrage ne
        // reutilise pas les revisions precedentes.
        if (response.frame && !response.unchanged) {
          revisionRef.current = revision;
          setScreen(response);
          setScreenError(null);
        } else if (revision > 0) {
          revisionRef.current = revision;
        }
      } catch (caught) {
        if (!cancelled) {
          setScreenError(errorMessage(caught));
          // En cas d'erreur, on espace les tentatives pour ne pas marteler l'API.
          delay = ERROR_RETRY_MS;
        }
      } finally {
        inFlight = false;
        if (!cancelled) schedule(delay);
      }
    }

    const renew = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        await api(`/players/${playerId}/screen/watch`, {
          method: 'POST',
          body: JSON.stringify({ active: true }),
        });
      } catch (caught) {
        if (!cancelled) setScreenError(errorMessage(caught));
      }
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || inFlight) return;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      void refresh();
      void renew();
    };

    void renew();
    void refresh();
    const leaseTimer = window.setInterval(() => void renew(), LEASE_RENEW_MS);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      window.clearInterval(leaseTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      // Relâche immédiatement l'observation ; le bail serveur expire aussi seul.
      void fetch(apiUrl(`/players/${playerId}/screen/watch`), {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ active: false }),
      }).catch(() => undefined);
    };
  }, [watching, playerId]);

  React.useEffect(() => {
    if (!watching) {
      setScreenTimedOut(false);
      return undefined;
    }
    setScreenTimedOut(false);
    // Relance le compte a rebours a chaque nouvelle image : signale un flux en pause.
    const timer = window.setTimeout(() => setScreenTimedOut(true), STALL_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [watching, screen?.frame?.revision]);

  // Decode la nouvelle image hors ecran avant de l'afficher : pas de flash noir
  // ni de clignotement entre deux images, et l'image precedente reste visible.
  React.useEffect(() => {
    const frame = screen?.frame;
    if (!watching || !frame) return undefined;
    let cancelled = false;
    let settled = false;
    const reveal = () => {
      if (cancelled || settled) return;
      settled = true;
      setDisplayedFrame(frame);
    };
    const image = new Image();
    image.onload = reveal;
    image.onerror = () => {
      if (cancelled || settled) return;
      settled = true;
      setScreenError('Impossible d’afficher la dernière image reçue.');
    };
    image.src = `data:${frame.mimeType};base64,${frame.imageBase64}`;
    if (typeof image.decode === 'function') {
      void image.decode().then(reveal).catch(() => undefined);
    }
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [watching, screen?.frame]);

  // Si l'agent devient hors ligne ou obsolete pendant l'observation, on l'arrete.
  React.useEffect(() => {
    if (agentReady || !watching) return;
    setWatching(false);
    setScreen(null);
    setDisplayedFrame(null);
    revisionRef.current = 0;
    setScreenError(
      `Observation arrêtée : l’agent GMod doit être en ligne avec la version ${MIN_AGENT_VERSION} ou plus.`,
    );
  }, [agentReady, watching]);

  const screenSrc = displayedFrame
    ? `data:${displayedFrame.mimeType};base64,${displayedFrame.imageBase64}`
    : null;

  const startScreen = async () => {
    if (!online || !agentReady) return;
    setScreenBusy(true);
    setScreenError(null);
    setScreenTimedOut(false);
    try {
      await api(`/players/${playerId}/screen/watch`, {
        method: 'POST',
        body: JSON.stringify({ active: true }),
      });
      revisionRef.current = 0;
      setScreen(null);
      setDisplayedFrame(null);
      setWatching(true);
      void onChanged?.();
    } catch (caught) {
      const message = errorMessage(caught);
      setScreenError(message);
      toast.error('Observation impossible', message);
    } finally {
      setScreenBusy(false);
    }
  };

  const stopScreen = async () => {
    setScreenBusy(true);
    try {
      await api(`/players/${playerId}/screen/watch`, {
        method: 'POST',
        body: JSON.stringify({ active: false }),
      });
    } catch {
      // Le bail expire de lui-meme : l'affichage local s'arrete quand meme.
    } finally {
      setWatching(false);
      setScreen(null);
      setDisplayedFrame(null);
      revisionRef.current = 0;
      setScreenError(null);
      setScreenTimedOut(false);
      setScreenBusy(false);
      void onChanged?.();
    }
  };

  return (
    <Card className={className}>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-accent-bright" /> Écran en jeu
          </span>
        }
        subtitle={
          watching
            ? 'Flux JPEG adaptatif (jusqu’à ~2 images/s), visible uniquement sur cette page.'
            : 'Observation à la demande, réservée aux porteurs de la permission players.screen.'
        }
        action={
          watching ? (
            <Badge tone={screenTimedOut ? 'warning' : 'success'} dot>
              {screenTimedOut ? 'Flux en pause' : 'En direct'}
            </Badge>
          ) : null
        }
      />
      <CardBody className="space-y-3">
        {!online ? (
          <InlineNotice tone="info">
            Le joueur est hors ligne : le suivi de l’écran sera disponible à sa prochaine connexion.
          </InlineNotice>
        ) : null}

        {online && !agentReady ? (
          <InlineNotice tone="warning">
            Observation indisponible : l’agent GMod doit être en ligne avec la version {MIN_AGENT_VERSION} ou plus.
          </InlineNotice>
        ) : null}

        <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border border-line bg-black">
          {watching && screenSrc ? (
            <img
              src={screenSrc}
              alt={`Écran en jeu de ${playerName}`}
              className="h-full w-full select-none object-contain"
              draggable={false}
              decoding="async"
            />
          ) : watching ? (
            <div className="px-6 text-center">
              <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
              <p className="mt-3 text-[12px] text-muted">En attente de la première image…</p>
              <p className="mt-1 text-[11px] text-faint">
                Le joueur doit être en jeu, menu Échap fermé, avec l’addon REDCORE {MIN_AGENT_VERSION} chargé.
              </p>
            </div>
          ) : (
            <div className="px-6 text-center">
              <Eye className="mx-auto h-6 w-6 text-faint" />
              <p className="mt-2 text-[12px] text-muted">Écran non observé.</p>
              <p className="mt-1 text-[11px] text-faint">
                Cliquez sur « Regarder l’écran » pour demander une capture au joueur.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-faint">
            {screen?.frame
              ? `Dernière image ${formatRelative(screen.frame.capturedAt)} · ${
                  screen.frame.width && screen.frame.height
                    ? `${screen.frame.width}×${screen.frame.height} · `
                    : ''
                }${formatBytes(screen.frame.bytes)}`
              : watching
                ? 'Aucune image reçue pour le moment.'
                : 'Aucune capture en cours.'}
          </div>
          <div className="flex flex-wrap gap-2">
            {watching ? (
              <Button size="sm" variant="danger" loading={screenBusy} onClick={() => void stopScreen()}>
                <Square className="h-3.5 w-3.5" /> Arrêter
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                loading={screenBusy}
                disabled={!online || !agentReady}
                onClick={() => void startScreen()}
              >
                <Eye className="h-3.5 w-3.5" /> Regarder l’écran
              </Button>
            )}
          </div>
        </div>

        {screenError ? <InlineNotice tone="danger">{screenError}</InlineNotice> : null}
        {watching && screenTimedOut ? (
          <InlineNotice tone="warning">
            {screen?.frame
              ? `Aucune nouvelle image depuis ${STALL_TIMEOUT_MS / 1000} s. La dernière image reste affichée. Vérifiez que le joueur est en jeu avec le menu Échap fermé et que l’agent exécute l’addon REDCORE ${MIN_AGENT_VERSION}.`
              : `Aucune image reçue pour le moment. Vérifiez que le serveur exécute bien l’addon REDCORE ${MIN_AGENT_VERSION}, que le joueur a le menu Échap fermé et que la capture ne dépasse pas la taille maximale (580 Ko).`}
          </InlineNotice>
        ) : null}

        <p className="text-[11px] leading-relaxed text-faint">
          Le joueur reçoit un message en jeu et un bandeau pendant l’observation. Le rythme et la qualité de la
          capture s’adaptent automatiquement pour limiter l’impact sur sa machine et sa connexion. Les images
          sont éphémères (mémoire serveur, jamais enregistrées) et chaque observation est inscrite au journal
          d’audit. Limite : les incrustations Steam/Discord ne sont pas capturées et l’image reste noire si le
          menu Échap est ouvert.
        </p>
      </CardBody>
    </Card>
  );
}
