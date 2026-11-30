package ug.caa.adpautomate.processing;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import ug.caa.adpautomate.processing.dto.ProcessingDtos.SignatureResponse;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;

import static ug.caa.adpautomate.processing.MansopsPdfSupport.*;

/** Official MANSOPS Appendix 4 / OF/83a portrait AIP Meta Data Form. */
final class Of83aPdfExporter {

  private static final float FOOTER_RESERVE = 48f;
  private static final float SIG_BLOCK = 56f;

  private static final String ADQ_DESC =
      "Indication if specific value of an attribute instance was originated, processed and handled in accordance to ADQ-IR regulation. "
          + "Allowable values: YES Yes - Data has been processed in accordance with the regulation; "
          + "NO No - Data has not been processed in accordance with the regulation)";

  private static final String REVIEW_DESC =
      "Date of last review of the data. Allowable values: [ALW_VALS_DATA] [DETAIL_TEXT]";

  private Of83aPdfExporter() {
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
          formCode == null || formCode.isBlank() ? "UCAA/DANS/AIM/OF/83a" : formCode);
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
      List<SignatureResponse> signatures,
      String formCode
  ) throws IOException {
    PageState page = newPage(doc, fonts, logo, formCode, true);
    float contentW = page.pageW - 2 * MARGIN;
    float itemW = contentW * 0.28f;
    float descW = contentW * 0.42f;
    float valueW = contentW - itemW - descW;

    page.y = headerTriple(page.cs, fonts.bold, page.y, itemW, descW, valueW, "Item", "Description", "Value");

    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "ADQ compliance",
        ADQ_DESC, text(payload.get("adqCompliance")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Review Date",
        REVIEW_DESC, text(payload.get("reviewDate")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Person Responsible",
        "Who amended/collected the data", text(payload.get("personResponsible")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Role",
        "Role of person who amended/collected the data", text(payload.get("role")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Operation performed",
        "The action performed (new data, amended data or withdrawn data)", text(payload.get("operation")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Date performed",
        "The date on which the data was captured, entered, amended or withdrawn",
        text(payload.get("datePerformed")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Standards applied",
        "Standards applied in originating/collecting the data (e.g applicable ICAO standards)",
        text(payload.get("standardsApplied")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Effective date",
        "Effective date", text(payload.get("effectiveDate")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Effective time",
        "Effective time", text(payload.get("effectiveTime")));

    page = sectionBanner(doc, fonts, logo, formCode, page, contentW,
        "For coordinate, distance, bearing and elevation data");
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Reference System",
        "The reference system used in the derivation of the co-ordinate",
        text(payload.get("referenceSystem")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Method Used",
        "The method used to obtain the coordinate, e.g surveyed, calculated or declared",
        text(payload.get("methodUsed")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Quality Attributes-Accuracy",
        "The recorded accuracy of the originated data", text(payload.get("qualityAccuracy")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Quality Attributes-Resolution",
        "The resolution of the data provided", text(payload.get("qualityResolution")));

    page = sectionBanner(doc, fonts, logo, formCode, page, contentW, "Converted/Transformed data");
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Conversion used",
        "The method used to convert the units of measurement or perform the transformation",
        text(payload.get("conversionUsed")));

    page = sectionBanner(doc, fonts, logo, formCode, page, contentW, "Tools Used");
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Tool",
        "The tool used in the process of originating the data provided", text(payload.get("tool")));
    page = metaRow(doc, fonts, logo, formCode, page, itemW, descW, valueW, "Version",
        "The version of the tool used", text(payload.get("toolVersion")));

    // Signature block is always anchored at the bottom of the last page (above the footer).
    float sigY = FOOTER_RESERVE + SIG_BLOCK;
    if (page.y < sigY + 8) {
      page.close();
      page = newPage(doc, fonts, logo, formCode, false);
    }
    SignatureResponse prepared = findSig(signatures, "preparedBy");
    drawSignatureLines(page.cs, fonts, MARGIN, sigY, contentW * 0.75f, "Prepared by", prepared);
    page.close();
  }

  private static PageState newPage(
      PDDocument doc,
      Fonts fonts,
      PDImageXObject logo,
      String formCode,
      boolean withTitle
  ) throws IOException {
    PDPage page = newPortraitPage();
    doc.addPage(page);
    PDPageContentStream cs = new PDPageContentStream(doc, page);
    float pageW = page.getMediaBox().getWidth();
    float pageH = page.getMediaBox().getHeight();
    float y = pageH - MARGIN;
    if (withTitle) {
      y = drawHeader(cs, fonts, logo, y, pageW, "AIP Meta Data Form");
      y -= 6;
    } else {
      y = drawHeader(cs, fonts, logo, y, pageW, "AIP Meta Data Form (continued)");
      y -= 6;
    }
    drawFooter(cs, fonts, pageW, formCode, "Rev 01, date 01/10/2026");
    return new PageState(cs, pageW, pageH, y);
  }

  private static PageState ensureSpace(
      PDDocument doc,
      Fonts fonts,
      PDImageXObject logo,
      String formCode,
      PageState page,
      float needed
  ) throws IOException {
    // Keep table content clear of the bottom signature band + footer.
    if (page.y - needed >= FOOTER_RESERVE + SIG_BLOCK + 8) {
      return page;
    }
    page.close();
    return newPage(doc, fonts, logo, formCode, false);
  }

  private static PageState sectionBanner(
      PDDocument doc,
      Fonts fonts,
      PDImageXObject logo,
      String formCode,
      PageState page,
      float contentW,
      String title
  ) throws IOException {
    float h = 14;
    page = ensureSpace(doc, fonts, logo, formCode, page, h + 4);
    strokeRect(page.cs, MARGIN, page.y - h, contentW, h);
    centered(page.cs, fonts.bold, BODY, MARGIN, page.y - h, contentW, h, title);
    page.y -= h;
    return page;
  }

  private static float headerTriple(
      PDPageContentStream cs,
      PDFont bold,
      float y,
      float itemW,
      float descW,
      float valueW,
      String a,
      String b,
      String c
  ) throws IOException {
    float h = 14;
    strokeRect(cs, MARGIN, y - h, itemW, h);
    strokeRect(cs, MARGIN + itemW, y - h, descW, h);
    strokeRect(cs, MARGIN + itemW + descW, y - h, valueW, h);
    textAt(cs, bold, BODY, MARGIN + 3, y - 10, a);
    textAt(cs, bold, BODY, MARGIN + itemW + 3, y - 10, b);
    textAt(cs, bold, BODY, MARGIN + itemW + descW + 3, y - 10, c);
    return y - h;
  }

  private static PageState metaRow(
      PDDocument doc,
      Fonts fonts,
      PDImageXObject logo,
      String formCode,
      PageState page,
      float itemW,
      float descW,
      float valueW,
      String item,
      String description,
      String value
  ) throws IOException {
    float descLines = Math.max(1, wrap(fonts.regular, 8, description, descW - 6).size());
    float valueLines = Math.max(1, wrap(fonts.regular, BODY, value.isBlank() ? " " : value, valueW - 6).size());
    float h = Math.max(18, Math.max(12 + descLines * 9f, 12 + valueLines * 11f));
    page = ensureSpace(doc, fonts, logo, formCode, page, h + 2);
    strokeRect(page.cs, MARGIN, page.y - h, itemW, h);
    strokeRect(page.cs, MARGIN + itemW, page.y - h, descW, h);
    strokeRect(page.cs, MARGIN + itemW + descW, page.y - h, valueW, h);
    drawWrapped(page.cs, fonts.bold, BODY, MARGIN + 3, page.y - 12, itemW - 6, item, h - 4);
    drawWrapped(page.cs, fonts.regular, 8, MARGIN + itemW + 3, page.y - 11, descW - 6, description, h - 4);
    drawWrapped(page.cs, fonts.regular, BODY, MARGIN + itemW + descW + 3, page.y - 12, valueW - 6,
        value.isBlank() ? " " : value, h - 4);
    page.y -= h;
    return page;
  }

  private static final class PageState {
    final PDPageContentStream cs;
    final float pageW;
    final float pageH;
    float y;

    PageState(PDPageContentStream cs, float pageW, float pageH, float y) {
      this.cs = cs;
      this.pageW = pageW;
      this.pageH = pageH;
      this.y = y;
    }

    void close() throws IOException {
      cs.close();
    }
  }
}
