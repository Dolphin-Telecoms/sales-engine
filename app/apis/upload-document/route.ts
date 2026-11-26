import OddoAxios from "@/src/libs/Oddo";
import { NextRequest, NextResponse } from "next/server";
import { getSessionPartner } from "@/src/libs/partnerSession";

const MAX_FILES = 3;
const MAX_BASE64_CHARS = 14_000_000; // about 10 MB per file
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

// Attaches the customer's signed contract / ID to their own Odoo contact. The record is always this browser's
// customer: the request can no longer choose the model or record to attach files to.
export async function POST(req: NextRequest) {
  try {
    const partnerId = await getSessionPartner(req);
    if (!partnerId) {
      return NextResponse.json(
        { message: "Your session has expired. Please enter your details again.", data: null },
        { status: 401 },
      );
    }

    const { vals_list }: { vals_list?: unknown } = await req.json();
    const files = (Array.isArray(vals_list) ? vals_list : []).slice(0, MAX_FILES);
    if (!files.length) {
      return NextResponse.json({ message: "No file", data: null }, { status: 400 });
    }

    const attachments = [];
    for (const f of files as Record<string, unknown>[]) {
      const datas = typeof f?.datas === "string" ? f.datas.replace(/^data:[^,]*,/, "") : "";
      const mimetype = typeof f?.mimetype === "string" ? f.mimetype : "";
      if (!datas || datas.length > MAX_BASE64_CHARS || !/^[A-Za-z0-9+/=\s]+$/.test(datas)) {
        return NextResponse.json({ message: "Invalid or too large file", data: null }, { status: 400 });
      }
      if (mimetype && !ALLOWED_TYPES.includes(mimetype)) {
        return NextResponse.json({ message: "Unsupported file type", data: null }, { status: 400 });
      }
      attachments.push({
        name: (typeof f?.name === "string" ? f.name : "document").slice(0, 128),
        datas,
        ...(mimetype ? { mimetype } : {}),
        description: "Signed service contract",
        res_model: "res.partner",
        res_id: partnerId,
      });
    }

    const response = await OddoAxios.post(`/json/2/ir.attachment/create`, {
      vals_list: attachments,
    }).then((res) => res.data);

    if (!response) {
      return NextResponse.json(
        { message: "Oddo customer upload document failed", data: response },
        { status: 500 },
      );
    }

    const attachmentIds = Array.isArray(response) ? response : [response];
    await OddoAxios.post(`/json/2/res.partner/message_post`, {
      ids: [partnerId],
      body: "<p>Signed service contract uploaded via the website</p>",
      message_type: "comment",
      body_is_html: true,
      attachment_ids: attachmentIds,
    });

    return NextResponse.json(
      { message: "Oddo customer upload document successful", data: response },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error in Oddo customer upload document API route:", (error as Error)?.message);
    return NextResponse.json(
      { message: "Something went wrong", data: null },
      { status: 500 },
    );
  }
}
