# Reference images from RDD2022 (Japan)

One image per damage class, shown on the dashboard so a reader can see what a road-damage detector
looks for. road-triage does not process these images: its detector is simulated and reports only a
damage class, a confidence and a position.

| Class                  | File               | Source path in the dataset                    |
| ---------------------- | ------------------ | --------------------------------------------- |
| D00 longitudinal crack | `Japan_007216.jpg` | `RDD2022/Japan/train/images/Japan_007216.jpg` |
| D10 transverse crack   | `Japan_005125.jpg` | `RDD2022/Japan/train/images/Japan_005125.jpg` |
| D20 alligator crack    | `Japan_000036.jpg` | `RDD2022/Japan/train/images/Japan_000036.jpg` |
| D40 pothole            | `Japan_001420.jpg` | `RDD2022/Japan/train/images/Japan_001420.jpg` |

- The images are unmodified copies. `annotations.json` holds the bounding boxes from the dataset's
  Pascal VOC annotations for these four images; the dashboard draws them as an overlay.
- Dataset: Arya, D., Maeda, H., Sekimoto, Y., Omata, H., Ghosh, S. K., Toshniwal, D., et al. (2022).
  _RDD2022 - The multi-national Road Damage Dataset released through CRDDC'2022_. figshare.
  <https://doi.org/10.6084/m9.figshare.21431547.v1>
- Data article: Arya, D., Maeda, H., Ghosh, S. K., Toshniwal, D., Sekimoto, Y. (2024). RDD2022: A
  multi-national image dataset for automatic road damage detection. _Geoscience Data Journal_,
  11(4), 846–862.
- License: the dataset authors publish the images under the
  [Creative Commons Attribution-ShareAlike 4.0 International License](https://creativecommons.org/licenses/by-sa/4.0/)
  (CC BY-SA 4.0), as stated in <https://github.com/sekilab/RoadDamageDetector#license>. That license
  covers these image files and `annotations.json`, not the rest of this repository.
