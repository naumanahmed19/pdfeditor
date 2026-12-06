import { Layers2, ScanText } from "lucide-react";
import {
  MenuGroup,
  MenuItem,
  MenuLabel,
  MenuSeparator,
} from "../ui/menu";
import { ProBadge } from "../ui/pro-badge";
import {
  CURRENT_PDF_TOOLS,
  GENERAL_TOOLS,
  localizeTool,
  type ToolScreen,
} from "./toolRegistry";
import { useTranslation } from "../../i18n";

interface ToolsMenuItemsProps {
  hasPdf: boolean;
  ocrBusy: boolean;
  onFlatten: () => void;
  onRunOcr: () => void;
  onSelectScreen: (screen: ToolScreen) => void;
}

/** Shared contents for every PickPDF tools menu entry point. */
export function ToolsMenuItems({
  hasPdf,
  ocrBusy,
  onFlatten,
  onRunOcr,
  onSelectScreen,
}: ToolsMenuItemsProps) {
  const { t } = useTranslation();
  return (
    <>
      <MenuGroup aria-label={t("toolsMenu.currentPdfTools")}>
        <MenuLabel>{t("toolsMenu.currentPdf")}</MenuLabel>
        {CURRENT_PDF_TOOLS.map((tool) => (
          <MenuItem key={tool.screen} onClick={() => onSelectScreen(tool.screen)}>
            <tool.icon className="h-4 w-4 text-muted-foreground" />
            {localizeTool(tool, t).menuLabel}
            {tool.tier === "pro" && <ProBadge className="ml-auto" />}
          </MenuItem>
        ))}
        <MenuItem disabled={!hasPdf || ocrBusy} onClick={onRunOcr}>
          <ScanText className="h-4 w-4 text-muted-foreground" />
          {t("toolsMenu.makeSearchable")}
        </MenuItem>
        <MenuItem disabled={!hasPdf} onClick={onFlatten}>
          <Layers2 className="h-4 w-4 text-muted-foreground" />
          {t("toolsMenu.flatten")}
        </MenuItem>
      </MenuGroup>
      <MenuSeparator />
      <MenuGroup aria-label={t("toolsMenu.generalTools")}>
        <MenuLabel>{t("toolsMenu.generalTools")}</MenuLabel>
        {GENERAL_TOOLS.map((tool) => (
          <MenuItem key={tool.screen} onClick={() => onSelectScreen(tool.screen)}>
            <tool.icon className="h-4 w-4 text-muted-foreground" />
            {localizeTool(tool, t).menuLabel}
            {tool.tier === "pro" && <ProBadge className="ml-auto" />}
          </MenuItem>
        ))}
      </MenuGroup>
    </>
  );
}
