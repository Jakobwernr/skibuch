#!/usr/bin/env python3
"""Baut und signiert "Skibuch Garmin.shortcut". Aufruf: python3 kurzbefehl.py

Der Kurzbefehl tauscht den Garmin-Schlüssel gegen ein Zugangstoken, holt die letzten Aktivitäten und legt sie in die
Zwischenablage. Der Schlüssel steht nicht in der Datei: Eine Importfrage holt ihn beim Hinzufügen vom Nutzer.
"""
import plistlib, subprocess, sys, tempfile, uuid
from pathlib import Path

NAME = "Skibuch Garmin"  # so ruft ihn app.js auf
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://personal.connectapi.garmin.com"  # andere Adresse nur zum Testen
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent / f"{NAME}.shortcut"
INPUT = {"Type": "ExtensionInput"}
actions = []

def text(*parts):
    """Text mit eingesetzten Variablen, jede belegt genau ein Platzhalterzeichen."""
    string, attachments = "", {}
    for part in parts:
        if isinstance(part, dict):
            attachments["{%d, 1}" % len(string)] = part
            string += "\ufffc"
        else:
            string += part
    return {"Value": {"string": string, "attachmentsByRange": attachments}, "WFSerializationType": "WFTextTokenString"}

def headers(**items):
    return {"Value": {"WFDictionaryFieldValueItems": [{"WFItemType": 0, "WFKey": text(k), "WFValue": v} for k, v in items.items()]}, "WFSerializationType": "WFDictionaryFieldValue"}

def add(identifier, output=None, **parameters):
    uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"skibuch/{len(actions)}")).upper()
    actions.append({"WFWorkflowActionIdentifier": "is.workflow.actions." + identifier, "WFWorkflowActionParameters": {"UUID": uid, **({"CustomOutputName": output} if output else {}), **parameters}})
    return {"Type": "ActionOutput", "OutputName": output or "Ergebnis", "OutputUUID": uid}

def clean(value, pattern, output):
    return add("text.replace", output, WFInput=text(value), WFReplaceTextFind=pattern, WFReplaceTextReplace="", WFReplaceTextRegularExpression=True)

key = clean(add("gettext", "Schlüssel", WFTextActionText=""), r"\s", "Schlüssel ohne Leerzeichen")
token = clean(add("downloadurl", "Antwort", WFURL=text(BASE + "/personalapitoken-service/personal-api/personal-api-key/token"), WFHTTPMethod="POST", ShowHeaders=True,
                  WFHTTPHeaders=headers(Authorization=text("ApiKey ", key), Accept=text("*/*"))), r'["\s]', "Zugang")
found = add("downloadurl", "Aktivitäten", WFURL=text(BASE + "/activitylist-service/activities/search/activities?limit=45&sortOrder=desc", INPUT), WFHTTPMethod="GET", ShowHeaders=True,
            WFHTTPHeaders=headers(Authorization=text("Bearer ", token), Accept=text("application/json")))
result = add("gettext", "Für Skibuch", WFTextActionText=text("skibuch-garmin:", found))
add("setclipboard", WFInput={"Value": result, "WFSerializationType": "WFTextTokenAttachment"}, WFLocalOnly=True)
add("notification", WFNotificationActionTitle="Skibuch", WFNotificationActionBody="Fertig. Geh zurück zu Skibuch und tippe auf „Übernehmen“.", WFNotificationActionSound=False)

workflow = {
    "WFWorkflowName": NAME,
    "WFWorkflowActions": actions,
    "WFWorkflowImportQuestions": [{"ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText", "DefaultValue": "", "Text": "Füge hier deinen Garmin-Schlüssel (Personal API Key) ein."}],
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 463140863, "WFWorkflowIconGlyphNumber": 59511},
    "WFWorkflowClientVersion": "2607.0.2", "WFWorkflowMinimumClientVersion": 900, "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowInputContentItemClasses": ["WFStringContentItem"], "WFWorkflowOutputContentItemClasses": [], "WFWorkflowTypes": [], "WFWorkflowHasShortcutInputVariables": True,
}
with tempfile.TemporaryDirectory() as folder:
    raw = Path(folder) / f"{NAME}.shortcut"
    raw.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", raw, "--output", OUT], check=True)
print(OUT, OUT.stat().st_size, "Bytes")
