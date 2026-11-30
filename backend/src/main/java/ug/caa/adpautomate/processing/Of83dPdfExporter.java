package ug.caa.adpautomate.processing;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import ug.caa.adpautomate.processing.dto.ProcessingDtos.SignatureResponse;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static ug.caa.adpautomate.processing.MansopsPdfSupport.*;

/** Official MANSOPS Appendix 4 / OF/83d landscape AIS Product Quality Check. */
final class Of83dPdfExporter {

  private Of83dPdfExporter() {
  }

  static byte[] export(
      String formCode,
      String recordKind,
      Map<String, Object> payload,
      List<SignatureResponse> signatures
  ) throws IOException {
    try (PDDocument doc = new PDDocument()) {
      Fonts fonts = loadFonts(doc);
      PDImageXObject logo = loadLogo(doc);
      drawForm(doc, fonts, logo, payload, recordKind, signatures,
          formCode == null || formCode.isBlank() ? "UCAA/DANS/AIM/OF/83d" : formCode);
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      doc.save(out);
      return out.toByteArray();
    }
  }

  private static void drawForm(
      PDDocument doc,
      Fonts fonts,
      PDImageXObject logo,
      Map<String, Object> payload,
      String recordKind,
      List<SignatureResponse> signatures,
      String formCode
  ) throws IOException {
    PDPage page = newLandscapePage();
    doc.addPage(page);
    float pageW = page.getMediaBox().getWidth();
    float pageH = page.getMediaBox().getHeight();
    float contentW = pageW - 2 * MARGIN;

    try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
      float y = pageH - MARGIN;
      y = drawHeader(cs, fonts, logo, y, pageW, "Part II: AIS PRODUCT QUALITY CHECK");
      y -= 4;

      y = yellowBanner(cs, fonts.bold, y, MARGIN, contentW, "Approval");
      float labelW = contentW * 0.45f;
      y = pairHeader(cs, fonts.bold, y, labelW, contentW - labelW, "Item", "Value");
      y = pairRow(cs, fonts, y, labelW, contentW - labelW, 16, "Affected Section", text(payload.get("affectedSection")));
      y = pairRow(cs, fonts, y, labelW, contentW - labelW, 16, "Approver (Person who approved the data for publication)",
          text(payload.get("approver")));
      y = pairRow(cs, fonts, y, labelW, contentW - labelW, 16, "Date of approval", text(payload.get("approvalDate")));

      y = yellowBanner(cs, fonts.bold, y, MARGIN, contentW,
          "Quality Check  (* Insert either 100% for compliance or 0% for non-compliance)");
      float itemW = contentW * 0.42f;
      float checkW = contentW - itemW;
      y = pairHeader(cs, fonts.bold, y, itemW, checkW, "Item", "Check");

      y = qcTickRow(cs, fonts, y, itemW, checkW, "*Accuracy", isHundred(payload.get("accuracy")),
          text(payload.get("accuracyComment")));
      y = qcTickRow(cs, fonts, y, itemW, checkW, "*Resolution", isHundred(payload.get("resolution")),
          text(payload.get("resolutionComment")));
      y = qcIntegrity(cs, fonts, y, itemW, checkW, text(payload.get("integrity")));
      y = qcTickRow(cs, fonts, y, itemW, checkW, "*Traceability", isHundred(payload.get("traceability")),
          text(payload.get("traceabilityComment")));
      y = qcTimeliness(cs, fonts, y, itemW, checkW, isHundred(payload.get("timeliness")),
          text(payload.get("finalDraftReviewDate")), text(payload.get("publicationDate")),
          text(payload.get("timelinessComment")));
      y = qcFormat(cs, fonts, y, itemW, checkW, text(payload.get("fileType")),
          isHundred(payload.get("format")), text(payload.get("formatComment")));
      y = pairRow(cs, fonts, y, itemW, checkW, 18, "Applicable Regulation(s)",
          text(payload.get("applicableRegulations")));

      Map<String, String> scores = completenessScores(payload);
      String column = activeColumn(recordKind, payload);
      y = yellowBanner(cs, fonts.bold, y, MARGIN, contentW,
          "Completeness — " + column + "  (* refer to the parameters below)");
      y = qcTickRow(cs, fonts, y, itemW, checkW, "*Completeness",
          scores.values().stream().filter(v -> !v.isBlank() && !"N/A".equalsIgnoreCase(v)).allMatch(MansopsPdfSupport::isHundred)
              && scores.values().stream().anyMatch(v -> !v.isBlank() && !"N/A".equalsIgnoreCase(v)),
          "");

      // Three-column completeness parameters
      List<Map.Entry<String, String>> items = new ArrayList<>();
      for (Map.Entry<String, String> e : scores.entrySet()) {
        items.add(e);
      }
      if (!items.isEmpty()) {
        int cols = Math.min(3, items.size());
        float colW = contentW / cols;
        int rows = (items.size() + cols - 1) / cols;
        float rowH = 22;
        for (int r = 0; r < rows; r++) {
          for (int c = 0; c < cols; c++) {
            int idx = c * rows + r;
            if (idx >= items.size()) {
              continue;
            }
            float x = MARGIN + c * colW;
            Map.Entry<String, String> entry = items.get(idx);
            strokeRect(cs, x, y - rowH, colW * 0.78f, rowH);
            strokeRect(cs, x + colW * 0.78f, y - rowH, colW * 0.22f, rowH);
            drawWrapped(cs, fonts.regular, 7, x + 2, y - 10, colW * 0.78f - 4, entry.getKey(), rowH - 4);
            if (isHundred(entry.getValue())) {
              textAt(cs, fonts.bold, 9, x + colW * 0.78f + 8, y - 13, "X");
            } else if (!entry.getValue().isBlank()) {
              textAt(cs, fonts.regular, 8, x + colW * 0.78f + 4, y - 13, entry.getValue());
            }
          }
          y -= rowH;
        }
      }

      // Confidence
      float ch = 16;
      strokeRect(cs, MARGIN, y - ch, contentW, ch);
      textAt(cs, fonts.bold, BODY, MARGIN + 4, y - 12,
          "CONFIDENCE LEVEL: " + text(payload.get("confidenceLevel")));
      y -= ch + 2;
      textAt(cs, fonts.italic, 8, MARGIN, y, "*100% for compliance, 0% for non-compliance");
      y -= 16;

      float half = (contentW - 16) / 2f;
      drawSignatureLines(cs, fonts, MARGIN, y, half, "AIS Product quality checked by",
          findSig(signatures, "productCheckedBy"));
      drawSignatureLines(cs, fonts, MARGIN + half + 16, y, half, "AIS Product quality check confirmed by",
          findSig(signatures, "productConfirmedBy"));

      drawFooter(cs, fonts, pageW, formCode, "Rev 00, date 01/10/2026");
    }
  }

  private static float pairHeader(
      PDPageContentStream cs,
      org.apache.pdfbox.pdmodel.font.PDFont bold,
      float y,
      float leftW,
      float rightW,
      String left,
      String right
  ) throws IOException {
    float h = 13;
    strokeRect(cs, MARGIN, y - h, leftW, h);
    strokeRect(cs, MARGIN + leftW, y - h, rightW, h);
    textAt(cs, bold, BODY, MARGIN + 3, y - 10, left);
    centered(cs, bold, BODY, MARGIN + leftW, y - h, rightW, h, right);
    return y - h;
  }

  private static float pairRow(
      PDPageContentStream cs,
      Fonts fonts,
      float y,
      float leftW,
      float rightW,
      float h,
      String left,
      String right
  ) throws IOException {
    strokeRect(cs, MARGIN, y - h, leftW, h);
    strokeRect(cs, MARGIN + leftW, y - h, rightW, h);
    drawWrapped(cs, fonts.regular, BODY, MARGIN + 3, y - 11, leftW - 6, left, h - 4);
    drawWrapped(cs, fonts.regular, BODY, MARGIN + leftW + 4, y - 11, rightW - 8, right.isBlank() ? " " : right, h - 4);
    return y - h;
  }

  private static float qcTickRow(
      PDPageContentStream cs,
      Fonts fonts,
      float y,
      float itemW,
      float checkW,
      String label,
      boolean tick,
      String comment
  ) throws IOException {
    float h = comment.isBlank() ? 16 : 24;
    strokeRect(cs, MARGIN, y - h, itemW, h);
    strokeRect(cs, MARGIN + itemW, y - h, checkW, h);
    textAt(cs, fonts.regular, BODY, MARGIN + 4, y - 12, label);
    float box = 11;
    float bx = MARGIN + 4 + stringWidth(fonts.regular, BODY, label) + 6;
    strokeRect(cs, bx, y - 14, box, box);
    if (tick) {
      textAt(cs, fonts.bold, 9, bx + 2, y - 12, "X");
    }
    if (!comment.isBlank()) {
      drawWrapped(cs, fonts.regular, BODY, MARGIN + itemW + 4, y - 12, checkW - 8, comment, h - 4);
    }
    return y - h;
  }

  private static float qcIntegrity(
      PDPageContentStream cs,
      Fonts fonts,
      float y,
      float itemW,
      float checkW,
      String integrity
  ) throws IOException {
    float rowH = 14;
    float h = rowH * 3;
    strokeRect(cs, MARGIN, y - h, itemW, h);
    textAt(cs, fonts.regular, BODY, MARGIN + 4, y - 16, "Integrity");
    String[] levels = {"Routine", "Essential", "Critical"};
    for (int i = 0; i < 3; i++) {
      float ry = y - i * rowH;
      strokeRect(cs, MARGIN + itemW, ry - rowH, checkW, rowH);
      boolean selected = levels[i].equalsIgnoreCase(integrity);
      float box = 9;
      strokeRect(cs, MARGIN + itemW + 4, ry - 11, box, box);
      if (selected) {
        textAt(cs, fonts.bold, 8, MARGIN + itemW + 5.5f, ry - 9, "X");
      }
      textAt(cs, fonts.regular, BODY, MARGIN + itemW + 18, ry - 10, levels[i]);
    }
    return y - h;
  }

  private static float qcTimeliness(
      PDPageContentStream cs,
      Fonts fonts,
      float y,
      float itemW,
      float checkW,
      boolean tick,
      String draft,
      String publication,
      String comment
  ) throws IOException {
    float h = 28;
    strokeRect(cs, MARGIN, y - h, itemW, h);
    textAt(cs, fonts.regular, BODY, MARGIN + 4, y - 12, "*Timeliness");
    float box = 11;
    float bx = MARGIN + 4 + stringWidth(fonts.regular, BODY, "*Timeliness") + 6;
    strokeRect(cs, bx, y - 14, box, box);
    if (tick) {
      textAt(cs, fonts.bold, 9, bx + 2, y - 12, "X");
    }
    if (!comment.isBlank()) {
      textAt(cs, fonts.regular, 8, MARGIN + 4, y - 24, truncate(comment, 60));
    }
    float half = checkW / 2f;
    strokeRect(cs, MARGIN + itemW, y - h, half, h);
    strokeRect(cs, MARGIN + itemW + half, y - h, half, h);
    textAt(cs, fonts.regular, 8, MARGIN + itemW + 3, y - 10, "Final draft review date:");
    textAt(cs, fonts.regular, BODY, MARGIN + itemW + 3, y - 22, draft);
    textAt(cs, fonts.regular, 8, MARGIN + itemW + half + 3, y - 10, "Publication date:");
    textAt(cs, fonts.regular, BODY, MARGIN + itemW + half + 3, y - 22, publication);
    return y - h;
  }

  private static float qcFormat(
      PDPageContentStream cs,
      Fonts fonts,
      float y,
      float itemW,
      float checkW,
      String fileType,
      boolean tick,
      String comment
  ) throws IOException {
    float h = Math.max(22, comment.isBlank() ? 22 : 28);
    strokeRect(cs, MARGIN, y - h, itemW, h);
    strokeRect(cs, MARGIN + itemW, y - h, checkW, h);
    textAt(cs, fonts.regular, BODY, MARGIN + 4, y - 12, "*Format (File Type)");
    float boxX = MARGIN + 4 + stringWidth(fonts.regular, BODY, "*Format (File Type)") + 8;
    float boxW = Math.min(90, itemW - (boxX - MARGIN) - 8);
    strokeRect(cs, boxX, y - 16, boxW, 12);
    textAt(cs, fonts.regular, 8, boxX + 3, y - 13, truncate(fileType, 18));
    if (tick) {
      strokeRect(cs, boxX + boxW + 4, y - 14, 10, 10);
      textAt(cs, fonts.bold, 8, boxX + boxW + 5.5f, y - 12, "X");
    }
    if (!comment.isBlank()) {
      drawWrapped(cs, fonts.regular, BODY, MARGIN + itemW + 4, y - 12, checkW - 8, comment, h - 4);
    }
    return y - h;
  }

  private static Map<String, String> completenessScores(Map<String, Object> payload) {
    Map<String, String> scores = new LinkedHashMap<>();
    if (payload.get("completeness") instanceof List<?> rows) {
      for (Object row : rows) {
        if (row instanceof Map<?, ?> map) {
          scores.put(text(map.get("item")), text(map.get("value")));
        }
      }
    }
    return scores;
  }

  private static String activeColumn(String recordKind, Map<String, Object> payload) {
    if (payload.get("completeness") instanceof List<?> rows && !rows.isEmpty()
        && rows.get(0) instanceof Map<?, ?> map) {
      String column = text(map.get("column"));
      if (!column.isBlank()) {
        return column;
      }
    }
    String upper = recordKind == null ? "" : recordKind.toUpperCase(Locale.ROOT);
    if (upper.contains("AIC")) {
      return "AIC";
    }
    if (upper.contains("AMDT") || (upper.contains("AIP") && !upper.contains("SUP"))) {
      return "AIP AMDT";
    }
    return "AIP SUP/NOTAM";
  }
}
