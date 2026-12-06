import { useEffect, useRef, useState } from "react";
import { FileKey2, FileSignature, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../store";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tip } from "../ui/tooltip";
import type { CertIdentity } from "../../lib/signatures";
import { Trans, useTranslation } from "../../i18n";

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * Sign with a digital certificate (.p12/.pfx): embeds an adbe.pkcs7.detached
 * (PKCS#7/CMS) signature over the whole file. The certificate password is
 * checked up front (identity preview), the actual signing runs through
 * applyBytesOp so the signed bytes become the document verbatim — Save then
 * writes them unchanged.
 */
export function SignModal({ open, onClose }: Props) {
  const { t } = useTranslation();
  const app = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [certFile, setCertFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [password, setPassword] = useState("");
  const [identity, setIdentity] = useState<CertIdentity | null>(null);
  const [identityErr, setIdentityErr] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [location, setLocation] = useState("");
  const [targetField, setTargetField] = useState("");
  const [emptyFields, setEmptyFields] = useState<string[]>([]);
  const [existingSigs, setExistingSigs] = useState(0);
  const [busy, setBusy] = useState(false);

  // Fresh document facts each time the dialog opens.
  useEffect(() => {
    if (!open || !app.docBytes) return;
    let alive = true;
    void import("../../lib/signatures").then(async (m) => {
      const [fields, sigs] = await Promise.all([
        m.listUnsignedSignatureFields(app.docBytes!),
        m.verifySignatures(app.docBytes!),
      ]);
      if (!alive) return;
      setEmptyFields(fields);
      setExistingSigs(sigs.length);
    });
    return () => {
      alive = false;
    };
  }, [open, app.docBytes, app.docVersion]);

  // Live identity preview once a certificate and password are present.
  useEffect(() => {
    setIdentity(null);
    setIdentityErr(null);
    if (!certFile || !password) return;
    let alive = true;
    const timer = setTimeout(() => {
      void import("../../lib/signatures")
        .then((m) => m.readP12Identity(certFile.bytes, password))
        .then((id) => {
          if (alive) setIdentity(id);
        })
        .catch((err) => {
          if (alive) {
            setIdentityErr(
              err instanceof Error ? err.message : t("docDialogs.sign.readError"),
            );
          }
        });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [certFile, password, t]);

  if (!open || !app.pdf) return null;

  const close = () => {
    setCertFile(null);
    setPassword("");
    setIdentity(null);
    setIdentityErr(null);
    setReason("");
    setLocation("");
    setTargetField("");
    onClose();
  };

  const pickFile = async (f: File) => {
    setCertFile({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  };

  const sign = async () => {
    if (!certFile || !identity) return;
    if (existingSigs > 0) {
      const ok = await app.requestConfirm({
        title: t("docDialogs.sign.existingTitle"),
        message: t("docDialogs.sign.existingMessage", { count: existingSigs }),
        confirmLabel: t("docDialogs.sign.signAnyway"),
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const opts = {
        p12: certFile.bytes,
        password,
        reason: reason.trim() || undefined,
        location: location.trim() || undefined,
        fieldName: targetField || undefined,
      };
      await app.applyBytesOp(async (b) => {
        const { signPdf } = await import("../../lib/signatures");
        return signPdf(b, opts);
      }, t("docDialogs.sign.signed"));
      toast.info(t("docDialogs.sign.saveHint"));
      window.dispatchEvent(
        new CustomEvent("pdfwb:open-sidebar-panel", { detail: { panel: "signatures" } }),
      );
      close();
    } finally {
      setBusy(false);
    }
  };

  const canSign = !!certFile && !!identity && !busy && !app.activeProtected;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={close}
    >
      <div
        className="w-full max-w-md rounded-2xl border bg-card p-5 shadow-shell"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <FileSignature className="h-4 w-4 text-muted-foreground" />
            {t("docDialogs.sign.title")}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={close}
            aria-label={t("docDialogs.close")}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {app.activeProtected ? (
          <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
            {t("docDialogs.sign.protected")}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border p-3">
              <p className="pb-2 text-sm font-medium">{t("docDialogs.sign.certFile")}</p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <FileKey2 className="h-3.5 w-3.5" />
                  {certFile ? t("docDialogs.sign.changeFile") : t("docDialogs.sign.chooseFile")}
                </Button>
                {certFile && (
                  <Tip label={certFile.name}>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {certFile.name}
                    </span>
                  </Tip>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".p12,.pfx,application/x-pkcs12"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void pickFile(f);
                }}
              />
              {certFile && (
                <div className="flex flex-col gap-1.5 pt-2">
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("docDialogs.sign.password")}
                    autoFocus
                  />
                  {identityErr && password && (
                    <p className="text-xs text-destructive">{identityErr}</p>
                  )}
                  {identity && (
                    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600" />
                      <span>
                        <Trans
                          i18nKey="docDialogs.sign.signAs"
                          components={{
                            name: <b>{identity.commonName ?? t("docDialogs.sign.noName")}</b>,
                          }}
                        />
                        {identity.organization ? ` — ${identity.organization}` : ""}
                        {identity.selfSigned
                          ? t("docDialogs.sign.selfSigned")
                          : identity.issuer
                            ? t("docDialogs.sign.issuedBy", { issuer: identity.issuer })
                            : "."}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-lg border p-3">
              <p className="pb-2 text-sm font-medium">{t("docDialogs.sign.details")}</p>
              <div className="flex flex-col gap-1.5">
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t("docDialogs.sign.reason")}
                />
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t("docDialogs.sign.location")}
                />
                {emptyFields.length > 0 && (
                  <label className="flex flex-col gap-1 pt-1 text-xs text-muted-foreground">
                    {t("docDialogs.sign.field")}
                    <select
                      className="h-8 rounded-md border bg-background px-2 text-sm text-foreground"
                      value={targetField}
                      onChange={(e) => setTargetField(e.target.value)}
                    >
                      <option value="">{t("docDialogs.sign.invisible")}</option>
                      {emptyFields.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              {t("docDialogs.sign.footnote")}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-4">
          <Button variant="outline" size="sm" onClick={close}>
            {t("dialogs.cancel")}
          </Button>
          {!app.activeProtected && (
            <Button size="sm" disabled={!canSign} onClick={() => void sign()}>
              <FileSignature className="h-3.5 w-3.5" />
              {t("docDialogs.sign.signDocument")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
