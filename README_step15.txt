step15 — CAD座標変換の監査・補正

今回の変更
- step13/14のCAD階別SVGを再確認し、親g要素のtranslateを抽出。
- CAD_5floors_local_geometry.jsonの各階・各要素にsource_to_local_translationを明示。
- 座標値は元SVG座標のままであり、translationを加えて初めてlocal座標になることを明記。
- CAD_5floors_coordinate_audit_step15.jsonに階別のviewBox、変換量、要素数を記録。

注意
- CAD単位から3Dモデル単位(mm等)への換算は未確定。
- エレベーター開口幅1mを基準にした縮尺・回転・平行移動の確定は次工程。
- 3Dの床・壁・家具・看板・円形台座等は今回変更していない。
- 元の台形外周・階別CAD SVG・step14までの修正は維持。
