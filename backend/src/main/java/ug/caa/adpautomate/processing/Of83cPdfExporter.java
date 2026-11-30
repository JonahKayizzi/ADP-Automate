package ug.caa.adpautomate.processing;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import ug.caa.adpautomate.processing.dto.ProcessingDtos.SignatureResponse;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static ug.caa.adpautomate.processing.MansopsPdfSupport.*;

/** Official MANSOPS Appendix 4 / OF/83c landscape Raw Data Processing Form. */
final class Of83cPdfExporter {

  private static final float FOOTER_RESERVE = 48f;
  private static final float SIG_BLOCK = 48f;

  private Of83cPdfExporter() {
  }

  static byte[] export(
      String formCode,
      Map<String, Object> payload,
      List<SignatureResponse> signatures
  ) throws IOException {
    try (PDDocument doc = new PDDocument()) {
      Fonts fonts = loadFonts(doc);
      PDImageXObject logo = loadLogo(doc);
      drawForm(doc, fonts, logo, payload, signatures,
          formCode == null || formCode.isBlank() ? "UCAA/DANS/AIM/OF/83c" : formCode);
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      doc.save(out);
      return out.toByteArray();
    }
  }

  @SuppressWarnings("unchecked")
  private static void drawForm(
      PDDocument doc,
      Fonts fonts,
      PDImageXObject logo,
      Map<String, Object> payload,
      List<SignatureResponse> signatures,
      String formCode
  ) throws IOException {
    PDPage page = newLandscapePage();
    doc.addPage(page);
    float pageW = page.getMediaBox().getWidth();
    float pageH = page.getMediaBox().getHeight();
    float contentW = pageW - 2 * MARGIN;

    List<Map<String, Object>> systems = payload.get("systems") instanceof List<?> list
        ? (List<Map<String, Object>>) (List<?>) list
        : List.of();
    List<Map<String, Object>> part1 = payload.get("part1") instanceof List<?> list
        ? (List<Map<String, Object>>) (List<?>) list
        : List.of();

    try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
      float y = pageH - MARGIN;
      y = drawHeader(cs, fonts, logo, y, pageW, "PART1: RAW DATA PROCESSING FORM");
      y -= 4;

      if (!systems.isEmpty()) {
        int cols = systems.size();
        float colW = contentW / cols;
        float headerH = 28;
        float maxSteps = 0;
        for (Map<String, Object> system : systems) {
          List<?> steps = system.get("steps") instanceof List<?> s ? s : List.of();
          maxSteps = Math.max(maxSteps, steps.size());
        }
        float stepH = 12;
        float bodyH = maxSteps * stepH + 4;

        for (int i = 0; i < cols; i++) {
          float x = MARGIN + i * colW;
          fillRect(cs, x, y - headerH, colW, headerH, YELLOW);
          strokeRect(cs, x, y - headerH, colW, headerH);
          String name = text(systems.get(i).get("name"));
          drawWrapped(cs, fonts.bold, 8, x + 2, y - 10, colW - 4, name, headerH - 4);
        }
        y -= headerH;

        for (int i = 0; i < cols; i++) {
          float x = MARGIN + i * colW;
          strokeRect(cs, x, y - bodyH, colW, bodyH);
          List<Map<String, Object>> steps = systems.get(i).get("steps") instanceof List<?> list
              ? (List<Map<String, Object>>) (List<?>) list
              : List.of();
          float sy = y - 10;
          for (Map<String, Object> step : steps) {
            boolean done = isHundred(step.get("done")) || "Yes".equalsIgnoreCase(text(step.get("done")));
            float box = 7;
            strokeRect(cs, x + 3, sy - 6, box, box);
            if (done) {
              textAt(cs, fonts.bold, 7, x + 4, sy - 5, "X");
            }
            drawWrapped(cs, fonts.regular, 7, x + 13, sy - 5, colW - 16, text(step.get("label")), 10);
            sy -= stepH;
          }
        }
        y -= bodyH + 8;
      }

      // Verification table
      float[] widths = {70, contentW * 0.28f, 90, contentW * 0.22f, contentW * 0.22f};
      // normalize last column
      float sum = 0;
      for (float w : widths) {
        sum += w;
      }
      widths[widths.length - 1] += contentW - sum;

      String[] headers = {"Action", "Description/AIP Page, Section", "Successfully Completed", "Remarks", "Signature"};
      float hh = 16;
      float x = MARGIN;
      for (int i = 0; i < headers.length; i++) {
        fillRect(cs, x, y - hh, widths[i], hh, YELLOW);
        strokeRect(cs, x, y - hh, widths[i], hh);
        drawWrapped(cs, fonts.bold, 8, x + 2, y - 11, widths[i] - 4, headers[i], hh - 4);
        x += widths[i];
      }
      y -= hh;

      List<Map<String, Object>> rows = new ArrayList<>(part1);
      if (rows.isEmpty()) {
        for (String label : List.of("Update", "1st Check", "2nd Check")) {
          rows.add(Map.of("label", label));
        }
      }
      for (Map<String, Object> row : rows) {
        float rh = 36;
        x = MARGIN;
        String[] vals = {
            text(row.get("label")),
            text(row.get("description")),
            text(row.get("completed")),
            text(row.get("remarks")),
            "Date: " + text(row.get("date")) + "  By: " + text(row.get("by"))
        };
        for (int i = 0; i < vals.length; i++) {
          strokeRect(cs, x, y - rh, widths[i], rh);
          drawWrapped(cs, fonts.regular, 8, x + 2, y - 11, widths[i] - 4, vals[i].isBlank() ? " " : vals[i], rh - 4);
          x += widths[i];
        }
        y -= rh;
      }

      // Sign-off lines anchored at the bottom of the page (above the footer).
      float sigY = FOOTER_RESERVE + SIG_BLOCK;
      float half = (contentW - 12) / 3f;
      drawSignatureLines(cs, fonts, MARGIN, sigY, half, "Update", findSig(signatures, "update"));
      drawSignatureLines(cs, fonts, MARGIN + half + 6, sigY, half, "1st Check", findSig(signatures, "firstCheck"));
      drawSignatureLines(cs, fonts, MARGIN + 2 * (half + 6), sigY, half, "2nd Check", findSig(signatures, "secondCheck"));

      drawFooter(cs, fonts, pageW, formCode, "Rev 00, date 01/10/2026");
    }
  }
}
