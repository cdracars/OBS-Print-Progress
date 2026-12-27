# File selection and print-start protocol findings

Checked 2026-11-15 against primary specifications and source-owned protocol notes. Research only: no printer was contacted and no print was started. Protocol support does not establish physical model/firmware qualification.

## Bambu A1 mini

[OpenBambuAPI FTPS reference](https://github.com/Doridian/OpenBambuAPI/blob/main/ftp.md) identifies implicit TLS on port 990, username `bblp`, and the printer's LAN access code. Standard FTP directory/list/retrieve/store operations can support remote files; the existing adapter already retrieves through this transport. Treat listing/upload as separate capabilities from starting.

The source-owned [MQTT protocol reference](https://github.com/Doridian/OpenBambuAPI/blob/main/mqtt.md#printproject_file) specifies local request/report topics under the device identity. Requests carry a sequence ID; command reports echo that sequence/command with a case-insensitive result. `print.project_file` selects an archive URL such as `ftp:///cache/name.gcode.3mf` and an inner plate such as `Metadata/plate_1.gcode`. Local project/profile/task/subtask IDs are `"0"`. Its options include `use_ams`, `ams_mapping`, bed leveling, flow/vibration calibration and timelapse. Do not assume the first plate or external spool matches operator intent. Reuse the existing owned MQTT connection and serialize writes; a positive command report is acceptance, not physical printing. Correlate sequence and command before resolving a request. Verify a later fresh job observation independently.

## Elegoo Centauri Carbon

The [official SDCP v3 specification](https://github.com/cbd-tech/SDCP-Smart-Device-Control-Protocol-V3.0.0/blob/main/SDCP%28Smart%20Device%20Control%20Protocol%29_V3.0.0_EN.md) defines file-list command 258 and print-start command 128, with request identity, board identity and ACK response. Start carries filename and starting layer; documented failures distinguish busy, absent files, checksum/read errors and model/format mismatches. Generic SDCP also describes multipart transfer in 1 MiB packets with whole-file MD5, offset, transfer UUID, total size and binary chunk. This generic document alone is insufficient evidence for CC firmware-specific endpoints.

The implementation owner's [pycentauri CC protocol notes](https://github.com/bjan/pycentauri/blob/main/docs/PROTOCOL.md) specifically confirm CC1 listing with `{"Url":"/local"}` or `/udisk`; returned file records include full names and size/layer/time metadata. CC1 print command 128 includes `Filename`, `StartLayer`, `Calibration_switch`, `PrintPlatformType`, `Tlp_Switch` and `slot_map`. Uploaded files are addressed under `/local/`. CC1 uploads use **HTTP port 80**, `POST /uploadFile/upload`, with the SDCP chunk fields; success code is `000000`. CC2 uses different MQTT methods and upload framing. Keep the CC1 adapter/model boundary explicit. These notes warn that unknown command probing can crash the control daemon and interrupt a print; do not discover unsupported operations by trial on active machines.

## PrusaLink

Prusa's [official OpenAPI](https://github.com/prusa3d/Prusa-Link-Web/blob/master/spec/openapi.yaml) defines `GET /api/v1/storage` and `GET /api/v1/files/{storage}/{path}` for available storage and file/folder metadata. `PUT` to the file URL uploads an octet-stream with content length; use `Print-After-Upload: ?0` to keep transfer separate from dispatch and avoid replacing existing content. `POST` to that file URL starts it only when no job is running, returning 204 on success or conflict/error statuses. Upload-by-PUT is an advertised capability; older firmware may require a legacy upload path, which should remain unsupported until implemented/tested. Preserve the existing digest/API-key authentication.

## Recommended delivery boundary

Implement file browsing/upload and one explicit start at a time through the same CI/permission/freshness/command-record boundary as existing controls. Require operator confirmation of machine, file/plate, material/profile and bed clearance. Never start as a side effect of browsing/uploading. Reject busy/stale/retired/unqualified targets, duplicate request IDs and changed selections; uncertain delivery stays unknown and is never retried automatically.

Moonraker's existing HTTP adapter is the smallest first vertical slice. Bambu can responsibly add browsing and archive/plate inspection next; expose start only after plate/material options, correlated MQTT handling and fake-protocol tests exist. CC1 and Prusa can follow their explicit family contracts. Keep native dashboard/slicer links available for unsupported paths. No live start belongs in automated verification.
