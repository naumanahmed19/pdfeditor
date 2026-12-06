import { useEffect, useState } from "react";
import { toast } from "sonner";
import packageInfo from "../../../package.json";
import {
  AI_REPORT_CATEGORIES,
  AI_REPORT_EMAIL,
  buildAiReport,
  copyAiReport,
  openAiReportEmail,
  type AiReportCategory,
  type AiReportDraft,
} from "../../lib/aiReport";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { useTranslation } from "../../i18n";

interface AiReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  response: string;
  provider: string;
  model: string;
  sendReport?: (draft: AiReportDraft) => Promise<void>;
}

export function AiReportDialog({
  open,
  onOpenChange,
  response,
  provider,
  model,
  sendReport = openAiReportEmail,
}: AiReportDialogProps) {
  const { t } = useTranslation();
  const [category, setCategory] = useState<AiReportCategory>("inappropriate");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCategory("inappropriate");
    setDetails("");
    setSubmitting(false);
  }, [open, response]);

  const submit = async () => {
    if (!response.trim() || submitting) return;
    const draft = buildAiReport({
      response,
      category,
      details,
      appVersion: packageInfo.version,
      provider,
      model,
    });

    setSubmitting(true);
    try {
      await sendReport(draft);
      onOpenChange(false);
    } catch {
      try {
        await copyAiReport(draft);
        toast.error(
          t("docDialogs.aiReport.copiedError", { email: AI_REPORT_EMAIL }),
        );
      } catch {
        toast.error(
          t("docDialogs.aiReport.openError", { email: AI_REPORT_EMAIL }),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-label={t("docDialogs.aiReport.title")} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("docDialogs.aiReport.title")}</DialogTitle>
          <DialogDescription>
            {t("docDialogs.aiReport.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">{t("docDialogs.aiReport.reason")}</span>
            <Select
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as AiReportCategory)
              }
              aria-label={t("docDialogs.aiReport.category")}
            >
              {AI_REPORT_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(`docDialogs.aiReport.categories.${option.value}`, {
                    defaultValue: option.label,
                  })}
                </option>
              ))}
            </Select>
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">{t("docDialogs.aiReport.details")}</span>
            <Textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={1000}
              placeholder={t("docDialogs.aiReport.detailsPlaceholder")}
              aria-label={t("docDialogs.aiReport.detailsAria")}
            />
          </label>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            {t("dialogs.cancel")}
          </Button>
          <Button onClick={() => void submit()} disabled={submitting}>
            {submitting ? t("docDialogs.aiReport.opening") : t("docDialogs.aiReport.continue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
