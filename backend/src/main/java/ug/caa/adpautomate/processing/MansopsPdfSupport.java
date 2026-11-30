package ug.caa.adpautomate.processing;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import ug.caa.adpautomate.processing.dto.ProcessingDtos.SignatureResponse;

import java.awt.Color;
import java.io.IOException;
import java.io.InputStream;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/** Shared MANSOPS Appendix 4 PDF drawing helpers (Times New Roman, CAA logo, burgundy footer). */
final class MansopsPdfSupport {

  static final ZoneId KAMPALA = ZoneId.of("Africa/Kampala");
  static final DateTimeFormatter DT =
      DateTimeFormatter.ofPattern("dd MMM yyyy HH:mm").withZone(KAMPALA);

  static final Color YELLOW = new Color(255, 242, 0);
  static final Color FOOTER_RULE = new Color(99, 36, 35);
  static final Color GRID = Color.BLACK;
  static final float MARGIN = 28f;
  static final float BODY = 10f;
  static final float HF = 11f;

  static final class Fonts {
    final PDFont regular;
    final PDFont bold;
    final PDFont italic;

    Fonts(PDFont regular, PDFont bold, PDFont italic) {
      this.regular = regular;
      this.bold = bold;
      this.italic = italic;
    }
  }

  private MansopsPdfSupport() {
  }

  static PDPage newLandscapePage() {
    return new PDPage(new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth()));
  }

  static PDPage newPortraitPage() {
    return new PDPage(PDRectangle.A4);
  }

  static Fonts loadFonts(PDDocument doc) throws IOException {
    PDFont regular = loadEmbedded(doc, "/forms/times.ttf", Standard14Fonts.FontName.TIMES_ROMAN);
    PDFont bold = loadEmbedded(doc, "/forms/timesbd.ttf", Standard14Fonts.FontName.TIMES_BOLD);
    PDFont italic = loadEmbedded(doc, "/forms/timesi.ttf", Standard14Fonts.FontName.TIMES_ITALIC);
    return new Fonts(regular, bold, italic);
  }

  private static PDFont loadEmbedded(PDDocument doc, String resource, Standard14Fonts.FontName fallback)
      throws IOException {
    try (InputStream in = MansopsPdfSupport.class.getResourceAsStream(resource)) {
      if (in != null) {
        return PDType0Font.load(doc, in, true);
      }
    } catch (IOException ignored) {
      // fall through
    }
    return new PDType1Font(fallback);
  }

  static PDImageXObject loadLogo(PDDocument doc) throws IOException {
    try (InputStream in = MansopsPdfSupport.class.getResourceAsStream("/forms/caa-uganda-logo.png")) {
      if (in == null) {
        return null;
      }
      return PDImageXObject.createFromByteArray(doc, in.readAllBytes(), "caa-logo");
    }
  }

  static void fillRect(PDPageContentStream cs, float x, float y, float w, float h, Color color)
      throws IOException {
    cs.setNonStrokingColor(color);
    cs.addRect(x, y, w, h);
    cs.fill();
    cs.setNonStrokingColor(Color.BLACK);
  }

  static void strokeRect(PDPageContentStream cs, float x, float y, float w, float h) throws IOException {
    cs.setStrokingColor(GRID);
    cs.setLineWidth(0.7f);
    cs.addRect(x, y, w, h);
    cs.stroke();
  }

  static void textAt(PDPageContentStream cs, PDFont font, float size, float x, float y, String value)
      throws IOException {
    cs.beginText();
    cs.setFont(font, size);
    cs.newLineAtOffset(x, y);
    cs.showText(safe(value));
    cs.endText();
  }

  static void centered(
      PDPageContentStream cs,
      PDFont font,
      float size,
      float x,
      float y,
      float w,
      float h,
      String value
  ) throws IOException {
    float tw = stringWidth(font, size, value);
    textAt(cs, font, size, x + Math.max(2, (w - tw) / 2f), y + h / 2f - size / 3f, value);
  }

  static float stringWidth(PDFont font, float size, String value) throws IOException {
    return font.getStringWidth(safe(value)) / 1000f * size;
  }

  static String safe(String value) {
    if (value == null) {
      return "";
    }
    return value.replace("\t", " ").replace("\r", " ").replace("\n", " ");
  }

  static String text(Object value) {
    return value == null ? "" : String.valueOf(value).trim();
  }

  static String nullSafe(String value) {
    return value == null ? "" : value;
  }

  static String truncate(String value, int max) {
    String t = text(value);
    if (t.length() <= max) {
      return t;
    }
    return t.substring(0, Math.max(0, max - 1)) + "…";
  }

  static List<String> wrap(PDFont font, float size, String value, float maxWidth) throws IOException {
    List<String> lines = new ArrayList<>();
    String remaining = value == null ? "" : value.replace("\r", "").replace("\n", " ").trim();
    if (remaining.isBlank()) {
      lines.add(" ");
      return lines;
    }
    while (!remaining.isEmpty()) {
      int fit = remaining.length();
      while (fit > 1 && stringWidth(font, size, remaining.substring(0, fit)) > maxWidth) {
        fit--;
      }
      if (fit < remaining.length()) {
        int space = remaining.lastIndexOf(' ', fit);
        if (space > 0) {
          fit = space;
        }
      }
      lines.add(remaining.substring(0, fit).trim());
      remaining = remaining.substring(fit).trim();
    }
    return lines;
  }

  static void drawWrapped(
      PDPageContentStream cs,
      PDFont font,
      float size,
      float x,
      float y,
      float maxWidth,
      String value,
      float maxHeight
  ) throws IOException {
    List<String> lines = wrap(font, size, value == null || value.isBlank() ? " " : value, maxWidth);
    float cursor = y;
    float minY = y - maxHeight + size;
    for (String line : lines) {
      if (cursor < minY) {
        break;
      }
      textAt(cs, font, size, x, cursor, line);
      cursor -= size + 1.5f;
    }
  }

  static float yellowBanner(
      PDPageContentStream cs,
      PDFont bold,
      float y,
      float x,
      float w,
      String title
  ) throws IOException {
    float h = 15;
    fillRect(cs, x, y - h, w, h, YELLOW);
    strokeRect(cs, x, y - h, w, h);
    centered(cs, bold, BODY, x, y - h, w, h, title);
    return y - h;
  }

  static float drawHeader(
      PDPageContentStream cs,
      Fonts fonts,
      PDImageXObject logo,
      float y,
      float pageW,
      String title
  ) throws IOException {
    float logoH = 36;
    float logoW = 72;
    if (logo != null) {
      cs.drawImage(logo, MARGIN, y - logoH, logoW, logoH);
    }
    centered(cs, fonts.bold, HF, MARGIN, y - 14, pageW - 2 * MARGIN, 14, "MANSOPS PART III - AIM");
    textAt(cs, fonts.bold, HF, pageW - MARGIN - 70, y - 12, "Appendix 4");
    centered(cs, fonts.bold, HF, MARGIN, y - 30, pageW - 2 * MARGIN, 14, title);
    return y - logoH - 4;
  }

  static void drawFooter(
      PDPageContentStream cs,
      Fonts fonts,
      float pageW,
      String formCode,
      String rev
  ) throws IOException {
    float y = 30;
    cs.setStrokingColor(FOOTER_RULE);
    cs.setLineWidth(2.2f);
    cs.moveTo(MARGIN, y + 12);
    cs.lineTo(pageW - MARGIN, y + 12);
    cs.stroke();
    cs.setLineWidth(0.7f);
    cs.setStrokingColor(GRID);

    textAt(cs, fonts.regular, HF, MARGIN, y, formCode);
    float revW = stringWidth(fonts.regular, HF, rev);
    textAt(cs, fonts.regular, HF, pageW - MARGIN - revW, y, rev);
    textAt(cs, fonts.italic, 8, MARGIN, y - 12,
        "This is a controlled document and must be checked against the master documents list for the latest revision level");
  }

  static float signatureField(
      PDPageContentStream cs,
      Fonts fonts,
      float x,
      float y,
      float w,
      String label,
      String value
  ) throws IOException {
    textAt(cs, fonts.regular, BODY, x, y, label);
    float labelW = stringWidth(fonts.regular, BODY, label) + 4;
    float lineStart = x + labelW;
    float lineEnd = x + w;
    dottedLine(cs, lineStart, y - 1, lineEnd, y - 1);
    if (value != null && !value.isBlank()) {
      textAt(cs, fonts.regular, BODY, lineStart + 2, y, value);
    }
    return y - 14;
  }

  static void dottedLine(PDPageContentStream cs, float x1, float y1, float x2, float y2)
      throws IOException {
    cs.setStrokingColor(GRID);
    cs.setLineWidth(0.9f);
    cs.setLineDashPattern(new float[] {1.2f, 1.8f}, 0);
    cs.moveTo(x1, y1);
    cs.lineTo(x2, y2);
    cs.stroke();
    cs.setLineDashPattern(new float[] {}, 0);
    cs.setLineWidth(0.7f);
  }

  static float drawSignatureLines(
      PDPageContentStream cs,
      Fonts fonts,
      float x,
      float y,
      float w,
      String title,
      SignatureResponse sig
  ) throws IOException {
    String name = sig != null && Boolean.TRUE.equals(sig.signed()) ? nullSafe(sig.signerName()) : "";
    String designation = sig != null && Boolean.TRUE.equals(sig.signed()) ? nullSafe(sig.designation()) : "";
    String signed = "";
    if (sig != null && Boolean.TRUE.equals(sig.signed()) && sig.signedAt() != null) {
      signed = DT.format(sig.signedAt());
    }
    y = signatureField(cs, fonts, x, y, w, title + ":", name);
    y = signatureField(cs, fonts, x, y, w, "Designation:", designation);
    y = signatureField(cs, fonts, x, y, w, "Signature:", signed);
    return y;
  }

  static SignatureResponse findSig(List<SignatureResponse> signatures, String key) {
    if (signatures == null) {
      return null;
    }
    for (SignatureResponse s : signatures) {
      if (key.equals(s.slotKey())) {
        return s;
      }
    }
    return null;
  }

  static boolean isHundred(Object value) {
    String score = text(value);
    return "100%".equals(score) || "Yes".equalsIgnoreCase(score) || "X".equalsIgnoreCase(score);
  }
}
