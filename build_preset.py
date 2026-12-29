import json

preset_data = {
    "default_gacha_titles": [
        "超・獣神祭",
        "激・獣神祭",
        "コラボガチャ",
        "モンコレDX",
        "新春ガチャ"
    ],
    "default_labels": {
        "baku": "爆死",
        "kojou": "恒常",
        "kakutei": "確定",
        "hoshidama": "星玉"
    }
}

with open("preset.json", "w", encoding="utf-8") as f:
    json.dump(preset_data, f, ensure_ascii=False, indent=2)

print("preset.json を生成しました。")