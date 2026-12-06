#!/usr/bin/env python3
"""
diagnose_all_overlaps.py
Comprehensive geometry, label-collision, arrow-crossing, container-containment,
and text-overflow diagnostic across all .drawio and .bpmn diagrams in TEECRAFT_FINAL_PACKAGE.
"""

from __future__ import annotations

import html
import json
import math
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(r"d:\STUDY\HK5\Hệ thống TMDT\Đồ án\TEECRAFT_FINAL_PACKAGE")
OUT_JSON = ROOT / "00_AUDIT" / "overlap_baseline.json"

FONT_REGULAR_PATH = r"C:\Windows\Fonts\arial.ttf"
FONT_BOLD_PATH = r"C:\Windows\Fonts\arialbd.ttf"

_DUMMY_IMG = Image.new("RGB", (10, 10), (255, 255, 255))
_DUMMY_DRAW = ImageDraw.Draw(_DUMMY_IMG)
_FONT_CACHE: Dict[Tuple[int, bool], ImageFont.FreeTypeFont] = {}


def get_font(size: int = 11, bold: bool = False) -> ImageFont.FreeTypeFont:
    key = (max(8, int(round(size))), bold)
    if key not in _FONT_CACHE:
        path = FONT_BOLD_PATH if bold else FONT_REGULAR_PATH
        _FONT_CACHE[key] = ImageFont.truetype(path, key[0])
    return _FONT_CACHE[key]


def clean_html_text(raw: str) -> str:
    if not raw:
        return ""
    s = raw.replace("&#xa;", "\n").replace("&#xA;", "\n").replace("&#10;", "\n")
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.IGNORECASE)
    s = re.sub(r"</(div|p|tr|li|h[1-6])>", "\n", s, flags=re.IGNORECASE)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    lines = [line.strip() for line in s.splitlines()]
    cleaned: List[str] = []
    for ln in lines:
        if ln or (cleaned and cleaned[-1] != ""):
            cleaned.append(ln)
    return "\n".join(cleaned).strip()


def measure_text_size(text: str, font_size: int = 11, bold: bool = False, pad_w: int = 12, pad_h: int = 8) -> Tuple[float, float]:
    if not text.strip():
        return (0.0, 0.0)
    font = get_font(font_size, bold=bold)
    bbox = _DUMMY_DRAW.multiline_textbbox((0, 0), text, font=font, spacing=4)
    w = (bbox[2] - bbox[0]) + pad_w
    h = (bbox[3] - bbox[1]) + pad_h
    return (float(w), float(h))


def parse_style(style_str: str) -> Dict[str, str]:
    res: Dict[str, str] = {}
    if not style_str:
        return res
    for part in style_str.split(";"):
        part = part.strip()
        if not part:
            continue
        if "=" in part:
            k, v = part.split("=", 1)
            res[k.strip()] = v.strip()
        else:
            res[part] = "1"
    return res


@dataclass
class Rect:
    x: float
    y: float
    w: float
    h: float

    @property
    def x2(self) -> float:
        return self.x + self.w

    @property
    def y2(self) -> float:
        return self.y + self.h

    @property
    def cx(self) -> float:
        return self.x + self.w / 2.0

    @property
    def cy(self) -> float:
        return self.y + self.h / 2.0

    def inflated(self, m: float) -> "Rect":
        return Rect(self.x - m, self.y - m, self.w + 2 * m, self.h + 2 * m)

    def shrunk(self, m: float) -> "Rect":
        nw = max(0.0, self.w - 2 * m)
        nh = max(0.0, self.h - 2 * m)
        return Rect(self.x + m, self.y + m, nw, nh)

    def intersects(self, other: "Rect") -> bool:
        if self.w <= 0 or self.h <= 0 or other.w <= 0 or other.h <= 0:
            return False
        return not (self.x2 <= other.x or other.x2 <= self.x or self.y2 <= other.y or other.y2 <= self.y)

    def border_segments(self) -> List[Tuple[Tuple[float, float], Tuple[float, float]]]:
        return [
            ((self.x, self.y), (self.x2, self.y)),
            ((self.x2, self.y), (self.x2, self.y2)),
            ((self.x2, self.y2), (self.x, self.y2)),
            ((self.x, self.y2), (self.x, self.y)),
        ]


def seg_intersects_rect(p1: Tuple[float, float], p2: Tuple[float, float], r: Rect) -> bool:
    if r.w <= 0 or r.h <= 0:
        return False
    x1, y1 = p1
    x2, y2 = p2
    dx = x2 - x1
    dy = y2 - y1
    t0, t1 = 0.0, 1.0
    for p, q in [(-dx, x1 - r.x), (dx, r.x2 - x1), (-dy, y1 - r.y), (dy, r.y2 - y1)]:
        if abs(p) < 1e-9:
            if q < 0:
                return False
        else:
            t = q / p
            if p < 0:
                if t > t1:
                    return False
                if t > t0:
                    t0 = t
            else:
                if t < t0:
                    return False
                if t < t1:
                    t1 = t
    return t0 <= t1


def seg_is_collinear_overlap(
    a1: Tuple[float, float], a2: Tuple[float, float],
    b1: Tuple[float, float], b2: Tuple[float, float],
    tol: float = 4.0, min_overlap: float = 8.0
) -> bool:
    ax1, ay1 = a1
    ax2, ay2 = a2
    bx1, by1 = b1
    bx2, by2 = b2

    a_horiz = abs(ay1 - ay2) < 2.0 and abs(ax1 - ax2) > 4.0
    b_horiz = abs(by1 - by2) < 2.0 and abs(bx1 - bx2) > 4.0
    if a_horiz and b_horiz:
        if abs(ay1 - by1) < tol:
            lo = max(min(ax1, ax2), min(bx1, bx2))
            hi = min(max(ax1, ax2), max(bx1, bx2))
            return (hi - lo) > min_overlap
        return False

    a_vert = abs(ax1 - ax2) < 2.0 and abs(ay1 - ay2) > 4.0
    b_vert = abs(bx1 - bx2) < 2.0 and abs(by1 - by2) > 4.0
    if a_vert and b_vert:
        if abs(ax1 - bx1) < tol:
            lo = max(min(ay1, ay2), min(by1, by2))
            hi = min(max(ay1, ay2), max(by1, by2))
            return (hi - lo) > min_overlap
        return False

    return False


def polyline_point_at(pts: List[Tuple[float, float]], rel_x: float) -> Tuple[float, float]:
    if not pts:
        return (0.0, 0.0)
    if len(pts) == 1:
        return pts[0]
    t = max(0.0, min(1.0, (rel_x + 1.0) / 2.0))
    segs = []
    total = 0.0
    for i in range(len(pts) - 1):
        d = math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
        segs.append((pts[i], pts[i + 1], d))
        total += d
    if total < 1e-6:
        return pts[0]
    target = t * total
    acc = 0.0
    for p1, p2, d in segs:
        if acc + d >= target or d < 1e-6:
            frac = (target - acc) / d if d > 1e-6 else 0.0
            return (p1[0] + frac * (p2[0] - p1[0]), p1[1] + frac * (p2[1] - p1[1]))
        acc += d
    return pts[-1]


# ---------------------------------------------------------------------------
# DRAW.IO DIAGNOSTIC
# ---------------------------------------------------------------------------

def diagnose_drawio(path: pathlib.Path) -> Dict:
    tree = ET.parse(path)
    root = tree.getroot()

    mx_root = root.find(".//mxGraphModel/root")
    if mx_root is None:
        mx_root = root.find(".//root")
    if mx_root is None:
        return {"error": "No mxGraphModel/root found"}

    cells: Dict[str, ET.Element] = {}
    for cell in mx_root.findall("mxCell"):
        cid = cell.attrib.get("id", "")
        if cid:
            cells[cid] = cell

    abs_rect: Dict[str, Rect] = {}
    styles: Dict[str, Dict[str, str]] = {}

    def get_abs_offset(cid: str, seen=None) -> Tuple[float, float]:
        if seen is None:
            seen = set()
        if cid in seen or cid not in cells:
            return (0.0, 0.0)
        seen.add(cid)
        c = cells[cid]
        if c.attrib.get("vertex") != "1":
            pid = c.attrib.get("parent", "")
            return get_abs_offset(pid, seen) if pid else (0.0, 0.0)
        geom = c.find("mxGeometry")
        x = float(geom.attrib.get("x", 0.0)) if geom is not None else 0.0
        y = float(geom.attrib.get("y", 0.0)) if geom is not None else 0.0
        pid = c.attrib.get("parent", "")
        px, py = get_abs_offset(pid, seen) if pid and pid not in ("0", "1") else (0.0, 0.0)
        return (px + x, py + y)

    for cid, c in cells.items():
        st = parse_style(c.attrib.get("style", ""))
        styles[cid] = st
        if c.attrib.get("vertex") == "1":
            geom = c.find("mxGeometry")
            if geom is not None:
                if geom.attrib.get("relative") == "1":
                    continue
                w = float(geom.attrib.get("width", 0.0))
                h = float(geom.attrib.get("height", 0.0))
                ax, ay = get_abs_offset(cid)
                abs_rect[cid] = Rect(ax, ay, w, h)

    parent_ids = set()
    for cid, c in cells.items():
        pid = c.attrib.get("parent", "")
        if pid and pid not in ("0", "1") and pid in abs_rect:
            parent_ids.add(pid)
    for cid, r in abs_rect.items():
        if r.w > 180 and r.h > 120:
            enclosed = 0
            for oid, or_rect in abs_rect.items():
                if oid == cid:
                    continue
                if or_rect.x >= r.x and or_rect.y >= r.y and or_rect.x2 <= r.x2 and or_rect.y2 <= r.y2 and or_rect.w > 20 and or_rect.h > 15:
                    enclosed += 1
                    if enclosed >= 2:
                        parent_ids.add(cid)
                        break

    content_boxes: Dict[str, Rect] = {}
    container_borders: List[Tuple[Tuple[float, float], Tuple[float, float]]] = []
    standalone_labels: List[Tuple[str, Rect, str, Optional[str]]] = []
    text_overflow_details: List[str] = []

    for cid, r in abs_rect.items():
        c = cells[cid]
        st = styles[cid]
        val = clean_html_text(c.attrib.get("value", ""))
        shape = st.get("shape", "")
        is_text = "text" in st or (st.get("strokeColor") == "none" and st.get("fillColor") in (None, "none", "#FFFFFF"))
        is_swimlane = "swimlane" in st or shape in ("umlFrame", "pool", "lane")
        is_lifeline = shape == "umlLifeline"
        is_frame = (
            st.get("fillColor") == "none"
            or st.get("pointerEvents") == "0"
            or (cid in parent_ids)
            or (st.get("dashed") == "1" and r.w > 180 and r.h > 120)
        )

        if is_lifeline:
            hdr_h = float(st.get("size", 40))
            hdr = Rect(r.x, r.y, r.w, hdr_h)
            content_boxes[cid] = hdr
            if val:
                fs = int(float(st.get("fontSize", 12)))
                tw, th = measure_text_size(val, fs, bold=st.get("fontStyle") == "1", pad_w=10, pad_h=8)
                if tw > hdr.w + 4 or th > hdr.h + 4:
                    text_overflow_details.append(f"{cid} ('{val[:25]}') need ({tw:.0f}x{th:.0f}) > ({hdr.w:.0f}x{hdr.h:.0f})")
            continue

        if is_swimlane or is_frame:
            container_borders.extend(r.border_segments())
            continue

        if is_text:
            parent_id = c.attrib.get("parent", "1")
            if parent_id not in ("0", "1") and parent_id in abs_rect:
                continue
            if not val:
                continue
            fs = int(float(st.get("fontSize", 11)))
            if fs >= 14 and r.y < 70:
                continue
            if r.w > 400 and ("Chú giải" in val or "Legend" in val or "Ghi chú" in val):
                continue
            tw, th = measure_text_size(val, fs, bold=st.get("fontStyle") == "1", pad_w=12, pad_h=8)
            used_rect = Rect(
                r.cx - max(r.w, tw) / 2.0,
                r.cy - max(r.h, th) / 2.0,
                max(r.w, tw),
                max(r.h, th),
            )
            has_white_bg = st.get("fillColor") == "#FFFFFF" or st.get("labelBackgroundColor") == "#FFFFFF"
            standalone_labels.append((cid, used_rect, val, "white_fill" if has_white_bg else None))
            continue

        if r.w <= 20 and not val:
            content_boxes[cid] = r
            continue
        content_boxes[cid] = r

        if val and shape != "umlActor":
            fs = int(float(st.get("fontSize", 11)))
            bold = st.get("fontStyle") == "1"
            avail_w = r.w * (0.85 if "ellipse" in st else 1.0)
            avail_h = r.h * (0.85 if "ellipse" in st else 1.0)
            tw, th = measure_text_size(val, fs, bold=bold, pad_w=10, pad_h=8)
            if st.get("html") == "1" and st.get("whiteSpace") == "wrap" and tw > avail_w + 4:
                words = val.split()
                lines_w = []
                cur = ""
                max_c = max(8, int((avail_w - 10) / (fs * 0.56)))
                for w_tok in words:
                    if len(cur) + len(w_tok) + 1 <= max_c:
                        cur = (cur + " " + w_tok).strip()
                    else:
                        if cur:
                            lines_w.append(cur)
                        cur = w_tok
                if cur:
                    lines_w.append(cur)
                tw, th = measure_text_size("\n".join(lines_w), fs, bold=bold, pad_w=10, pad_h=8)
            if tw > avail_w + 4 or th > avail_h + 4:
                text_overflow_details.append(f"{cid} ('{val[:25]}') need ({tw:.0f}x{th:.0f}) > ({avail_w:.0f}x{avail_h:.0f})")

    edges_poly: Dict[str, List[Tuple[float, float]]] = {}
    edge_endpoints: Dict[str, Tuple[Optional[str], Optional[str]]] = {}
    edge_labels: List[Tuple[str, Rect, str, bool]] = []

    def resolve_anchor(vid: Optional[str], side_x: Optional[str], side_y: Optional[str], fallback_pt: Optional[Tuple[float, float]]) -> Optional[Tuple[float, float]]:
        if vid and vid in abs_rect:
            r = abs_rect[vid]
            ex = float(side_x) if side_x is not None else 0.5
            ey = float(side_y) if side_y is not None else 0.5
            return (r.x + ex * r.w, r.y + ey * r.h)
        return fallback_pt

    for cid, c in cells.items():
        if c.attrib.get("edge") != "1":
            continue
        st = styles[cid]
        geom = c.find("mxGeometry")
        src_id = c.attrib.get("source")
        tgt_id = c.attrib.get("target")
        edge_endpoints[cid] = (src_id, tgt_id)

        src_pt_el = geom.find("mxPoint[@as='sourcePoint']") if geom is not None else None
        tgt_pt_el = geom.find("mxPoint[@as='targetPoint']") if geom is not None else None
        sp_fallback = (float(src_pt_el.attrib.get("x", 0)), float(src_pt_el.attrib.get("y", 0))) if src_pt_el is not None else None
        tp_fallback = (float(tgt_pt_el.attrib.get("x", 0)), float(tgt_pt_el.attrib.get("y", 0))) if tgt_pt_el is not None else None

        p_start = resolve_anchor(src_id, st.get("exitX"), st.get("exitY"), sp_fallback)
        p_end = resolve_anchor(tgt_id, st.get("entryX"), st.get("entryY"), tp_fallback)
        if p_start is None or p_end is None:
            continue

        pts: List[Tuple[float, float]] = [p_start]
        if geom is not None:
            arr = geom.find("Array[@as='points']")
            if arr is not None:
                for pt in arr.findall("mxPoint"):
                    pts.append((float(pt.attrib.get("x", 0)), float(pt.attrib.get("y", 0))))
        pts.append(p_end)
        edges_poly[cid] = pts

        val = clean_html_text(c.attrib.get("value", ""))
        if val:
            fs = int(float(st.get("fontSize", 10)))
            tw, th = measure_text_size(val, fs, bold=st.get("fontStyle") == "1", pad_w=12, pad_h=8)
            rel_x = float(geom.attrib.get("x", 0.0)) if (geom is not None and geom.attrib.get("relative") == "1") else 0.0
            anchor = polyline_point_at(pts, rel_x)
            off_el = geom.find("mxPoint[@as='offset']") if geom is not None else None
            dx = float(off_el.attrib.get("x", 0.0)) if off_el is not None else 0.0
            dy = float(off_el.attrib.get("y", 0.0)) if off_el is not None else 0.0
            cx = anchor[0] + dx
            cy = anchor[1] + dy
            vlp = st.get("verticalLabelPosition", "middle")
            va = st.get("verticalAlign", "middle")
            if vlp == "top" or va == "bottom":
                cy -= th / 2.0 + 2.0
            elif vlp == "bottom" or va == "top":
                cy += th / 2.0 + 2.0
            lbl_rect = Rect(cx - tw / 2.0, cy - th / 2.0, tw, th)
            has_white_bg = st.get("labelBackgroundColor", "") == "#FFFFFF"
            edge_labels.append((cid, lbl_rect, val, has_white_bg))

    m_lbl_own = 0
    m_lbl_other = 0
    m_lbl_box = 0
    m_lbl_lbl = 0
    m_arr_box_col = 0
    m_overflow = len(text_overflow_details)
    details: List[str] = [f"overflow: {d}" for d in text_overflow_details[:5]]

    all_labels: List[Tuple[str, Rect, Optional[str], bool]] = []
    for eid, lr, txt, wbg in edge_labels:
        all_labels.append((eid, lr, eid, wbg))
    for cid, lr, txt, wbg_flag in standalone_labels:
        all_labels.append((cid, lr, None, wbg_flag is not None))

    for lid, lr, own_eid, has_wbg in all_labels:
        if has_wbg:
            m_lbl_own += 1
            details.append(f"white_bg: {lid}")
        for eid, pts in edges_poly.items():
            inflated_lr = lr.inflated(6.0)
            hit = any(seg_intersects_rect(pts[i], pts[i + 1], inflated_lr) for i in range(len(pts) - 1))
            if hit:
                if eid == own_eid:
                    if not has_wbg:
                        m_lbl_own += 1
                        details.append(f"lbl_own: {lid} on {eid}")
                else:
                    m_lbl_other += 1
                    details.append(f"lbl_other: {lid} on {eid}")

        for bid, br in content_boxes.items():
            if lr.intersects(br.inflated(10.0)):
                m_lbl_box += 1
                details.append(f"lbl_box: {lid} hits {bid}")
                break

        inflated_border_lr = lr.inflated(3.0)
        if any(seg_intersects_rect(s1, s2, inflated_border_lr) for s1, s2 in container_borders):
            m_lbl_box += 1
            details.append(f"lbl_border: {lid}")

    for i in range(len(all_labels)):
        for j in range(i + 1, len(all_labels)):
            if all_labels[i][1].inflated(4.0).intersects(all_labels[j][1].inflated(4.0)):
                m_lbl_lbl += 1
                details.append(f"lbl_lbl: {all_labels[i][0]} vs {all_labels[j][0]}")

    all_segs: List[Tuple[str, Tuple[float, float], Tuple[float, float]]] = []
    for eid, pts in edges_poly.items():
        st_e = styles.get(eid, {})
        if st_e.get("endArrow") == "none" and st_e.get("dashed") == "1":
            continue
        src_id, tgt_id = edge_endpoints.get(eid, (None, None))
        for i in range(len(pts) - 1):
            p1, p2 = pts[i], pts[i + 1]
            all_segs.append((eid, p1, p2))
            for bid, br in content_boxes.items():
                if bid in (src_id, tgt_id):
                    continue
                if seg_intersects_rect(p1, p2, br.shrunk(2.0)):
                    m_arr_box_col += 1
                    details.append(f"arr_box: {eid} crosses {bid}")
                    break

    for i in range(len(all_segs)):
        eid1, a1, a2 = all_segs[i]
        for j in range(i + 1, len(all_segs)):
            eid2, b1, b2 = all_segs[j]
            if eid1 == eid2:
                continue
            if seg_is_collinear_overlap(a1, a2, b1, b2, tol=4.0, min_overlap=10.0):
                m_arr_box_col += 1
                details.append(f"collinear: {eid1} vs {eid2}")

    # Container containment check: verify non-actor/non-legend content boxes sit cleanly inside their Package/Cluster/System container
    cont_rects: Dict[str, Rect] = {}
    for cid, r in abs_rect.items():
        st = styles[cid]
        val = clean_html_text(cells[cid].attrib.get("value", ""))
        if r.w > 220 and r.h > 130 and st.get("shape", "") != "umlLifeline":
            if val.startswith(("Package ", "Cụm ", "Phân hệ ")):
                cont_rects[cid] = r

    for bid, br in content_boxes.items():
        st_b = styles.get(bid, {})
        val_b = clean_html_text(cells[bid].attrib.get("value", ""))
        if st_b.get("shape") in ("umlActor", "umlLifeline") or br.w <= 25 or br.h <= 20:
            continue
        if (br.y < 70 and br.w > 600) or (br.w > 400 and ("Chú giải" in val_b or "Legend" in val_b)):
            continue
        if any(k in bid.lower() for k in ("act", "ext", "note", "leg", "start", "end", "init", "final")):
            continue
        for cid, cr in cont_rects.items():
            if bid == cid or (br.w > cr.w and br.h > cr.h):
                continue
            if br.intersects(cr):
                if br.x < cr.x + 6 or br.y < cr.y + 26 or br.x2 > cr.x2 - 6 or br.y2 > cr.y2 - 6:
                    m_arr_box_col += 1
                    details.append(f"box_outside_container: {bid} spills out of {cid}")
        if cont_rects and not any(br.intersects(cr) for cr in cont_rects.values()):
            if "Cổng " not in val_b and "External" not in val_b and "Hệ thống Ngoài" not in val_b:
                m_arr_box_col += 1
                details.append(f"box_outside_container: {bid} outside all containers")

    return {
        "label_vs_own_arrow": m_lbl_own,
        "label_vs_other_arrow": m_lbl_other,
        "label_vs_box": m_lbl_box,
        "label_vs_label": m_lbl_lbl,
        "arrow_vs_box_or_collinear": m_arr_box_col,
        "text_overflow_box": m_overflow,
        "total_errors": m_lbl_own + m_lbl_other + m_lbl_box + m_lbl_lbl + m_arr_box_col + m_overflow,
        "sample_details": details[:12],
    }


# ---------------------------------------------------------------------------
# BPMN DIAGNOSTIC
# ---------------------------------------------------------------------------

NS_BPMN = {
    "bpmn": "http://www.omg.org/spec/BPMN/20100524/MODEL",
    "bpmndi": "http://www.omg.org/spec/BPMN/20100524/DI",
    "dc": "http://www.omg.org/spec/DD/20100524/DC",
    "di": "http://www.omg.org/spec/DD/20100524/DI",
}


def diagnose_bpmn(path: pathlib.Path) -> Dict:
    tree = ET.parse(path)
    root = tree.getroot()

    sem_names: Dict[str, Tuple[str, str]] = {}
    for elem in root.iter():
        tag = elem.tag.split("}")[-1]
        eid = elem.attrib.get("id")
        if eid:
            sem_names[eid] = (tag, (elem.attrib.get("name") or "").strip())

    shapes: Dict[str, Tuple[str, Rect, Optional[Rect]]] = {}
    pools: List[Rect] = []
    container_borders: List[Tuple[Tuple[float, float], Tuple[float, float]]] = []
    content_boxes: Dict[str, Rect] = {}
    text_overflow_details: List[str] = []

    for sh in root.findall(".//bpmndi:BPMNShape", NS_BPMN):
        be = sh.attrib.get("bpmnElement", "")
        b_el = sh.find("dc:Bounds", NS_BPMN)
        if b_el is None:
            continue
        r = Rect(float(b_el.attrib["x"]), float(b_el.attrib["y"]), float(b_el.attrib["width"]), float(b_el.attrib["height"]))
        lbl_el = sh.find("bpmndi:BPMNLabel/dc:Bounds", NS_BPMN)
        lbl_r = Rect(float(lbl_el.attrib["x"]), float(lbl_el.attrib["y"]), float(lbl_el.attrib["width"]), float(lbl_el.attrib["height"])) if lbl_el is not None else None
        tag, name = sem_names.get(be, ("unknown", ""))
        shapes[be] = (tag, r, lbl_r)

        if tag in ("participant", "lane"):
            container_borders.extend(r.border_segments())
            if tag == "participant":
                pools.append(r)
        else:
            content_boxes[be] = r
            if ("Task" in tag or tag in ("task", "subProcess", "callActivity")) and name:
                words = name.split()
                lines, cur = [], ""
                max_chars = max(10, int((r.w - 14) / 6.2))
                for w in words:
                    if len(cur) + len(w) + 1 <= max_chars:
                        cur = (cur + " " + w).strip()
                    else:
                        if cur:
                            lines.append(cur)
                        cur = w
                if cur:
                    lines.append(cur)
                wtw, wth = measure_text_size("\n".join(lines), 11, bold=False, pad_w=12, pad_h=8)
                if wth > r.h + 4 or wtw > r.w + 4:
                    text_overflow_details.append(f"{be} ('{name[:25]}') wrapped ({wtw:.0f}x{wth:.0f}) > ({r.w:.0f}x{r.h:.0f})")

    edges_poly: Dict[str, Tuple[str, List[Tuple[float, float]], Optional[Rect], str]] = {}
    edge_endpoints: Dict[str, Tuple[str, str]] = {}
    for elem in root.iter():
        tag = elem.tag.split("}")[-1]
        if tag in ("sequenceFlow", "messageFlow", "association"):
            eid = elem.attrib.get("id", "")
            edge_endpoints[eid] = (elem.attrib.get("sourceRef", ""), elem.attrib.get("targetRef", ""))

    for ed in root.findall(".//bpmndi:BPMNEdge", NS_BPMN):
        be = ed.attrib.get("bpmnElement", "")
        pts = [(float(wp.attrib["x"]), float(wp.attrib["y"])) for wp in ed.findall("di:waypoint", NS_BPMN)]
        lbl_el = ed.find("bpmndi:BPMNLabel/dc:Bounds", NS_BPMN)
        lbl_r = Rect(float(lbl_el.attrib["x"]), float(lbl_el.attrib["y"]), float(lbl_el.attrib["width"]), float(lbl_el.attrib["height"])) if lbl_el is not None else None
        tag, name = sem_names.get(be, ("sequenceFlow", ""))
        edges_poly[be] = (tag, pts, lbl_r, name)

    m_lbl_own = 0
    m_lbl_other = 0
    m_lbl_box = 0
    m_lbl_lbl = 0
    m_arr_box_col = 0
    m_overflow = len(text_overflow_details)
    details: List[str] = list(text_overflow_details[:5])

    pools_sorted = sorted(pools, key=lambda p: p.y)
    for i in range(len(pools_sorted) - 1):
        gap = pools_sorted[i + 1].y - pools_sorted[i].y2
        if gap < 110.0:
            m_lbl_box += 1
            details.append(f"pool_gap: {gap:.1f}px < 110px")

    def _wrap_lbl(txt: str, mc: int = 22) -> str:
        if not txt or "\n" in txt or len(txt) <= mc:
            return txt
        words, lines, cur = txt.split(), [], ""
        for w in words:
            if len(cur) + len(w) + 1 <= mc:
                cur = (cur + " " + w).strip()
            else:
                if cur:
                    lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
        return "\n".join(lines[:2] + [" ".join(lines[2:])] if len(lines) > 3 else lines)

    all_labels: List[Tuple[str, Rect, Optional[str]]] = []
    for be, (tag, r, lbl_r) in shapes.items():
        _, name = sem_names.get(be, ("", ""))
        if ("Gateway" in tag or "Event" in tag or "gateway" in tag or "event" in tag) and name:
            if lbl_r is None:
                m_lbl_box += 1
                details.append(f"missing_BPMNLabel_shape: {be}")
            else:
                tw, th = measure_text_size(_wrap_lbl(name, 22), 11, bold=False, pad_w=8, pad_h=6)
                eff_r = Rect(lbl_r.cx - max(lbl_r.w, tw) / 2.0, lbl_r.cy - max(lbl_r.h, th) / 2.0, max(lbl_r.w, tw), max(lbl_r.h, th))
                all_labels.append((f"lbl_{be}", eff_r, None))

    for be, (tag, pts, lbl_r, name) in edges_poly.items():
        if name:
            if lbl_r is None:
                m_lbl_own += 1
                details.append(f"missing_BPMNLabel_edge: {be}")
            else:
                tw, th = measure_text_size(_wrap_lbl(name, 24), 11, bold=False, pad_w=8, pad_h=6)
                eff_r = Rect(lbl_r.cx - max(lbl_r.w, tw) / 2.0, lbl_r.cy - max(lbl_r.h, th) / 2.0, max(lbl_r.w, tw), max(lbl_r.h, th))
                all_labels.append((f"lbl_{be}", eff_r, be))

    for lid, lr, own_eid in all_labels:
        for be, (tag, pts, _, _) in edges_poly.items():
            inflated_lr = lr.inflated(6.0)
            hit = any(seg_intersects_rect(pts[i], pts[i + 1], inflated_lr) for i in range(len(pts) - 1))
            if hit:
                if be == own_eid:
                    m_lbl_own += 1
                    details.append(f"lbl_own: {lid} on {be}")
                else:
                    m_lbl_other += 1
                    details.append(f"lbl_other: {lid} on {be}")

        for bid, br in content_boxes.items():
            if lid == f"lbl_{bid}":
                if lr.shrunk(3.0).intersects(br):
                    m_lbl_box += 1
                    details.append(f"lbl_box: {lid} overlaps own {bid}")
                    break
            elif lr.intersects(br.inflated(8.0)):
                m_lbl_box += 1
                details.append(f"lbl_box: {lid} hits {bid}")
                break

        inflated_border = lr.inflated(3.0)
        if any(seg_intersects_rect(s1, s2, inflated_border) for s1, s2 in container_borders):
            m_lbl_box += 1
            details.append(f"lbl_border: {lid}")

    for i in range(len(all_labels)):
        for j in range(i + 1, len(all_labels)):
            if all_labels[i][1].inflated(4.0).intersects(all_labels[j][1].inflated(4.0)):
                m_lbl_lbl += 1
                details.append(f"lbl_lbl: {all_labels[i][0]} vs {all_labels[j][0]}")

    all_segs: List[Tuple[str, Tuple[float, float], Tuple[float, float]]] = []
    for be, (tag, pts, _, _) in edges_poly.items():
        src_id, tgt_id = edge_endpoints.get(be, ("", ""))
        for i in range(len(pts) - 1):
            p1, p2 = pts[i], pts[i + 1]
            all_segs.append((be, p1, p2))
            for bid, br in content_boxes.items():
                if bid in (src_id, tgt_id):
                    continue
                if seg_intersects_rect(p1, p2, br.shrunk(2.0)):
                    m_arr_box_col += 1
                    details.append(f"arr_box: {be} crosses {bid}")
                    break

    for i in range(len(all_segs)):
        eid1, a1, a2 = all_segs[i]
        for j in range(i + 1, len(all_segs)):
            eid2, b1, b2 = all_segs[j]
            if eid1 == eid2:
                continue
            if seg_is_collinear_overlap(a1, a2, b1, b2, tol=4.0, min_overlap=10.0):
                m_arr_box_col += 1
                details.append(f"collinear: {eid1} vs {eid2}")

    return {
        "label_vs_own_arrow": m_lbl_own,
        "label_vs_other_arrow": m_lbl_other,
        "label_vs_box": m_lbl_box,
        "label_vs_label": m_lbl_lbl,
        "arrow_vs_box_or_collinear": m_arr_box_col,
        "text_overflow_box": m_overflow,
        "total_errors": m_lbl_own + m_lbl_other + m_lbl_box + m_lbl_lbl + m_arr_box_col + m_overflow,
        "sample_details": details[:12],
    }


def main() -> int:
    files = sorted(
        list(ROOT.rglob("*.drawio")) + list(ROOT.rglob("*.bpmn")),
        key=lambda p: str(p).lower(),
    )
    results: Dict[str, Dict] = {}
    print(f"{'File':<62} | Own | Oth | Box | Lbl | Arr | Ovf | TOT")
    print("-" * 102)
    total_all = 0
    bad_files = 0
    for f in files:
        rel = str(f.relative_to(ROOT)).replace("\\", "/")
        res = diagnose_drawio(f) if f.suffix.lower() == ".drawio" else diagnose_bpmn(f)
        results[rel] = res
        tot = res.get("total_errors", 0)
        total_all += tot
        if tot > 0:
            bad_files += 1
        print(
            f"{rel:<62} | {res['label_vs_own_arrow']:>3} | {res['label_vs_other_arrow']:>3} | "
            f"{res['label_vs_box']:>3} | {res['label_vs_label']:>3} | "
            f"{res['arrow_vs_box_or_collinear']:>3} | {res['text_overflow_box']:>3} | {tot:>3}"
        )
    print("-" * 102)
    print(f"Scanned {len(files)} files: {len(files) - bad_files} CLEAN (0 errors), {bad_files} WITH ERRORS (total={total_all}).")
    OUT_JSON.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
