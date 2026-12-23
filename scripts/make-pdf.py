"""Create the DepotWeave review packet from verified production captures."""
from pathlib import Path

from PIL import Image
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/pdf/DepotWeave.pdf"
OUT.parent.mkdir(parents=True, exist_ok=True)
for name, filename in [("Body", "Arial.ttf"), ("Bold", "Arial Bold.ttf")]:
    pdfmetrics.registerFont(TTFont(name, "/System/Library/Fonts/Supplemental/" + filename))

app = "https://depotweave.vercel.app/"
repo = "https://github.com/alaminvyn/depotweave"
primus = "https://github.com/primus-labs/primus-fhe"
base = HexColor("#111815")
panel = HexColor("#1a2620")
edge = HexColor("#3b5044")
ink = HexColor("#eff7f2")
muted = HexColor("#b8c8bf")
green = HexColor("#78e1b5")
amber = HexColor("#f1bc76")

pdf = canvas.Canvas(str(OUT), pagesize=(612, 792))
pdf.setTitle("DepotWeave | Primus FHE review packet")
pdf.setAuthor("DepotWeave")

def text(x, y, value, size=11, font="Body", color=ink):
    pdf.setFont(font, size)
    pdf.setFillColor(color)
    pdf.drawString(x, y, value)

def para(x, top, width, value, size=10.6, leading=15):
    paragraph = Paragraph(value, ParagraphStyle("body", fontName="Body", fontSize=size,
                                                leading=leading, textColor=muted))
    _, height = paragraph.wrap(width, 1000)
    paragraph.drawOn(pdf, x, top - height)

def box(x, y, width, height):
    pdf.setFillColor(panel)
    pdf.setStrokeColor(edge)
    pdf.roundRect(x, y, width, height, 7, stroke=1, fill=1)

def link(x, y, label, url):
    text(x, y, label, 10.4, "Bold", green)
    width = pdfmetrics.stringWidth(label, "Bold", 10.4)
    pdf.linkURL(url, (x, y - 3, x + width, y + 11), relative=0)

def image(path, x, top, width, height_cap, crop_height=None, crop_from=0):
    picture = Image.open(ROOT / path)
    if crop_height:
        picture = picture.crop((0, crop_from, picture.width, min(picture.height, crop_from + crop_height)))
    scale = min(width / picture.width, height_cap / picture.height)
    height = picture.height * scale
    pdf.drawImage(ImageReader(picture), x, top - height, picture.width * scale, height, mask="auto")
    return height

def background(number):
    pdf.setFillColor(base)
    pdf.rect(0, 0, 612, 792, fill=1, stroke=0)
    pdf.setStrokeColor(edge)
    pdf.line(40, 42, 572, 42)
    text(40, 24, "DEPOTWEAVE  /  PRIMUS FHE REVIEW PACKET", 8, "Bold", muted)
    text(540, 24, f"0{number} / 02", 8, "Bold", muted)

background(1)
image("public/depotweave-logo.png", 38, 759, 244, 51)
text(42, 668, "Protect inventory.", 42, "Bold")
text(42, 620, "Coordinate supply.", 42, "Bold")
para(42, 594, 520, "Evaluate spare-part allocations without giving the evaluator inventory levels, protected reserves or supplier eligibility.", 12, 17)
link(42, 543, "Open production workspace", app)
link(210, 543, "View source", repo)
link(306, 543, "Primus FHE library", primus)

box(42, 451, 254, 73)
box(314, 451, 254, 73)
text(55, 494, "23 full assignments", 22, "Bold", green)
text(55, 470, "Matched the independent reference", 10.1, color=muted)
text(327, 494, "63 encrypted checks", 22, "Bold", green)
text(327, 470, "Stock, protected reserve and eligibility", 10.1, color=muted)
text(42, 428, "PRODUCTION  /  CUSTODIAN WORKSPACE", 9, "Bold", amber)
image("docs/screenshots/desktop.jpg", 42, 415, 526, 319, crop_height=940)
para(42, 78, 523, "The joint reserve blocks assigning both work orders to North. The verified North/East split ranks first. Recommendations remain pending stock confirmation.", 9.4, 13)
pdf.showPage()

background(2)
text(42, 739, "Reproduce the allocation", 34, "Bold")
para(42, 711, 526, "The example uses one synthetic spare-part SKU, two work orders, and three supply pools. Run it in the browser or reproduce the matrix from source.", 11, 15)
image("docs/screenshots/mobile.jpg", 42, 658, 167, 430, crop_height=970, crop_from=1045)
text(42, 220, "MOBILE  /  VERIFIED PLAN", 8, "Bold", amber)
x = 222
for y, title, description in [
    (657, "1. Evaluate the snapshot", "Choose Evaluate privately. North can supply either order individually. Both orders together would cross its protected reserve. The North/East split is feasible."),
    (567, "2. Inspect alternatives", "Open the assignment matrix to see the joint-demand and eligibility blocks. Select a partial plan and inspect its route. The ranking uses public lead time after decryption."),
    (477, "3. Repeat in a separate evaluator", "Export the encrypted request. Open Evaluator in a separate browser and return the encrypted result to the original custodian tab, which retains the secret key."),
    (387, "4. Check the reference", "Run npm test to replay the genuine WASM circuit against the independent reference. The browser also checks its decrypted output before releasing recommendations."),
    (297, "Trust boundaries", "The evaluator receives only ciphertext, public metadata and evaluation material. The custodian can see source inventory. The fixture uses experimental Primus parameters."),
]:
    text(x, y, title, 15.4, "Bold")
    para(x, y - 11, 345, description)
link(x, 217, "Open evaluator", app + "?role=evaluator")
link(x, 194, "Read architecture and trust boundaries", repo + "/blob/main/docs/ARCHITECTURE.md")
link(x, 171, "Review automated tests", repo + "/blob/main/tests/circuit.test.mjs")
text(42, 117, "Operational scope", 14, "Bold")
para(42, 102, 524, "Use synthetic inputs. Confirm stock, permissions and lead time outside the prototype before moving parts. Formal Builder eligibility remains unconfirmed.")
pdf.save()
