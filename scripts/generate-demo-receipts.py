import os
import shutil
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public", "demo-receipts")
os.makedirs(OUT_DIR, exist_ok=True)

FONT_MONO = r"C:\Windows\Fonts\consola.ttf"
FONT_MONO_B = r"C:\Windows\Fonts\consolab.ttf"
FONT_SANS = r"C:\Windows\Fonts\segoeui.ttf"
FONT_SANS_B = r"C:\Windows\Fonts\segoeuib.ttf"
FONT_JP = r"C:\Windows\Fonts\msgothic.ttc"
FONT_UNI = r"C:\Windows\Fonts\ARIALUNI.ttf"


def make_receipt_image(lines, width=720, bg=(250, 249, 244), font_path=FONT_MONO, bold_path=FONT_MONO_B):
    pad_x = 46
    pad_y = 44
    line_h = 34
    height = pad_y * 2 + len(lines) * line_h + 40
    img = Image.new("RGB", (width, height), bg)
    draw = ImageDraw.Draw(img)

    # Subtle paper border
    draw.rectangle([16, 16, width - 17, height - 17], outline=(215, 212, 202), width=2)

    f_reg = ImageFont.truetype(font_path, 22)
    f_bold = ImageFont.truetype(bold_path if os.path.exists(bold_path) else font_path, 25)
    f_title = ImageFont.truetype(bold_path if os.path.exists(bold_path) else font_path, 30)

    y = pad_y
    for kind, text in lines:
        if kind == "title":
            draw.text((pad_x, y), text, fill=(18, 24, 38), font=f_title)
            y += line_h + 6
        elif kind == "bold":
            draw.text((pad_x, y), text, fill=(18, 24, 38), font=f_bold)
            y += line_h
        elif kind == "hr":
            draw.line([(pad_x, y + 12), (width - pad_x, y + 12)], fill=(170, 168, 158), width=2)
            y += line_h
        elif kind == "muted":
            draw.text((pad_x, y), text, fill=(95, 102, 114), font=f_reg)
            y += line_h
        else:
            draw.text((pad_x, y), text, fill=(30, 36, 48), font=f_reg)
            y += line_h
    return img


# 1. Indian Receipt in INR (with GST, exceeds Rs 1500 meal policy)
img1 = make_receipt_image([
    ("title", "THIRD WAVE COFFEE ROASTERS"),
    ("muted", "Indiranagar 100ft Rd, Bengaluru, KA 560038"),
    ("muted", "GSTIN: 29AABCT1234D1Z5  |  Tel: +91-80-4123-8900"),
    ("hr", ""),
    ("reg", "Tax Invoice: TWC-BLR-2026-8841"),
    ("reg", "Date: 2026-11-18      Time: 13:42"),
    ("reg", "Payment: Corporate Visa **** 4821"),
    ("hr", ""),
    ("reg", "2x Cold Brew Tonic             580.00"),
    ("reg", "2x Avocado Sourdough Toast     740.00"),
    ("reg", "1x Almond Croissant            241.90"),
    ("hr", ""),
    ("reg", "Subtotal                      1561.90"),
    ("reg", "CGST (9.0%)                    140.57"),
    ("reg", "SGST (9.0%)                    140.57"),
    ("hr", ""),
    ("bold", "GRAND TOTAL (INR)       Rs. 1,843.04"),
    ("muted", "Thank you for visiting Third Wave Coffee!"),
], font_path=FONT_SANS, bold_path=FONT_SANS_B)
p1 = os.path.join(OUT_DIR, "01-bengaluru-third-wave-coffee-inr.png")
img1.save(p1, "PNG")

# 2. US Receipt in USD (PDF format, dated 2026-11-20 matching prompt FX example!)
img2 = make_receipt_image([
    ("title", "BLUE BOTTLE COFFEE & ROASTERY"),
    ("muted", "66 Mint St, San Francisco, CA 94103, USA"),
    ("muted", "Receipt #: BBC-SF-99204"),
    ("hr", ""),
    ("reg", "Date: 2026-11-20      Time: 09:15 AM PST"),
    ("reg", "Card: Amex Platinum **** 1004"),
    ("hr", ""),
    ("reg", "4x Single Origin Pour Over      34.00"),
    ("reg", "3x Espresso Flight              27.00"),
    ("reg", "2x Whole Bean Reserve Bag       52.00"),
    ("hr", ""),
    ("reg", "Subtotal                      $113.00"),
    ("reg", "CA Sales Tax (10.18%)          $11.50"),
    ("hr", ""),
    ("bold", "TOTAL AMOUNT (USD)            $124.50"),
    ("muted", "All amounts in US Dollars (USD)."),
])
p2 = os.path.join(OUT_DIR, "02-san-francisco-blue-bottle-usd.pdf")
img2.save(p2, "PDF", resolution=150.0)

# 3. European German-Language Receipt in EUR (Accommodation)
img3 = make_receipt_image([
    ("title", "HOTEL MITTE BERLIN GMBH"),
    ("muted", "Friedrichstrasse 112, 10117 Berlin, Deutschland"),
    ("muted", "USt-IdNr: DE294810221  |  Rechnung: HMB-2026-4419"),
    ("hr", ""),
    ("reg", "Datum: 12.11.2026     Uhrzeit: 08:20 CET"),
    ("reg", "Zahlungsart: Firmenkreditkarte Mastercard"),
    ("hr", ""),
    ("reg", "1x Business Einzelzimmer        128.04 EUR"),
    ("reg", "1x Fruehstuecksbuffet            10.28 EUR"),
    ("hr", ""),
    ("reg", "Nettobetrag                     138.32 EUR"),
    ("reg", "MwSt (7.0%)                       9.68 EUR"),
    ("hr", ""),
    ("bold", "GESAMTBETRAG (EUR)             148.00 EUR"),
    ("muted", "Vielen Dank fuer Ihren Aufenthalt!"),
])
p3 = os.path.join(OUT_DIR, "03-berlin-hotel-eur.png")
img3.save(p3, "PNG")

# 4. Multilingual Japanese Receipt in JPY (Travel & Transport - Shinkansen)
img4 = make_receipt_image([
    ("title", "領収書  JR東海 (JR CENTRAL)"),
    ("muted", "東京駅 新幹線改札内窓口   TEL 03-5555-0192"),
    ("hr", ""),
    ("reg", "発行日: 2026年10月28日   10:05"),
    ("reg", "領収番号: JRC-20261028-7731"),
    ("hr", ""),
    ("reg", "品目: 新幹線のぞみ 指定席 (東京 → 京都)"),
    ("reg", "乗車券 + 特急券                  12,882 円"),
    ("reg", "消費税 (10%)                      1,288 円"),
    ("hr", ""),
    ("bold", "合計金額 (JPY)               ¥14,170"),
    ("reg", "支払方法: 法人クレジットカード"),
    ("muted", "上記金額正に領収いたしました。"),
], font_path=FONT_JP, bold_path=FONT_JP)
p4 = os.path.join(OUT_DIR, "04-tokyo-shinkansen-jpy.png")
img4.save(p4, "PNG")

# 5. Blurry & Cropped Receipt (Triggers blurry/cropped quality & missing fields)
img5_raw = make_receipt_image([
    ("title", "METRO EXPRESS CAB"),
    ("muted", "Airport Pickup Gate 4"),
    ("hr", ""),
    ("reg", "Date: 2026-12-01"),
    ("reg", "Trip Fare:  4?0.00"),
    ("bold", "TOTAL:     [SMUDGED]"),
], bg=(236, 236, 232))
img5_blur = img5_raw.filter(ImageFilter.GaussianBlur(radius=4.5))
w5, h5 = img5_blur.size
img5_cropped = img5_blur.crop((20, 10, w5 - 110, h5 - 45))
p5 = os.path.join(OUT_DIR, "05-blurry-cropped-taxi-receipt.png")
img5_cropped.save(p5, "PNG")

# 6. Exact Duplicate Receipt (copy of 01-bengaluru-third-wave-coffee-inr.png)
p6 = os.path.join(OUT_DIR, "06-duplicate-third-wave-coffee-inr.png")
shutil.copyfile(p1, p6)

# 7. UK Office Supplies Receipt in GBP with missing tax breakdown
img7 = make_receipt_image([
    ("title", "PAPERCHASE & CO LONDON"),
    ("muted", "214 Tottenham Court Rd, London W1T 7PT, UK"),
    ("hr", ""),
    ("reg", "Date: 2026-12-03      Time: 16:18 GMT"),
    ("reg", "Ref: PC-LON-55312"),
    ("hr", ""),
    ("reg", "2x Moleskine Hardcover A5       36.00 GBP"),
    ("reg", "1x USB-C Hub Adapter            24.40 GBP"),
    ("reg", "4x Pilot G2 Gel Pens             8.00 GBP"),
    ("hr", ""),
    ("bold", "TOTAL PAID (GBP)               £68.40"),
    ("muted", "Tax breakdown not printed on customer copy."),
], font_path=FONT_SANS, bold_path=FONT_SANS_B)
p7 = os.path.join(OUT_DIR, "07-london-office-supplies-missing-tax.png")
img7.save(p7, "PNG")

print("Generated 7 demo receipts in:", OUT_DIR)
