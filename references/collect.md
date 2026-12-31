# EGO 搜索、字段核验和明确要求的整款采集

淘宝天猫详情默认先用 ShopPrism。已有扩展资料用[字段核验](fields.md)，不要执行后文的整款 next 或 product。原 EGO 断点必须经原工具确认，登录或异常期间不允许换来源。

以下相对路径以本 Skill 根目录为准。浏览器操作先读本机 `ego-browser skill`，升级或上下文压缩后重读。若有站点插件提示，遵循当前版本指南。使用允许浏览器控制的执行通道。

## 环境分诊

- `probe` 是只读检查。`cli_found` 仅说明有可执行工具。`bundle_only` 表示 macOS 识别到应用但缺少 CLI。`not_detected` 表示常用位置未检测到，不能据此断定其他安装位置也不存在。若 PATH 缺失，用探测到的可信可执行路径重读指南。
- CLI 缺失或不支持 `skill` 时按本机 `ego-browser` Skill 的 `references/install.md` 指引诊断。没有安装授权时先说明缺少什么。已有安装时不重复安装。CLI 连接、沙箱或启动失败，按其 `references/mcp.md` 处理。不得自行启用 MCP 或换浏览器绕开。
- `start` 真正创建任务空间，只有 `connected` 才算能调用。目标页的查询词或商品 ID、可用字段匹配后才可报告该站点可读。登录或人机验证按指南 `task.handOff()` 并告知用户，已交还时不再操作。用户明确完成后用 `takeOverTaskSpace` 回到原空间。拒绝访问时不绕过，不用其他账号或隐蔽接口。

## 只读预览与复用

只调研已有材料时不运行浏览器。已锁定名单的 RUN 可直接执行以下命令。preview 使用系统 Node.js 本地计算，复用在线分组函数。cache.py 使用交付所用 Python 环境，逐张校验图片尺寸、可读性和已有摘要。

```sh
python3 -B scripts/ego.py preview "$RUN"
"$PY" -B scripts/cache.py "$RUN"
```

- 查看原始采集时间、已完成阶段、待补项目和暂停原因。预览的规格位置基于已存标签，无法预测未打开商品、实时库存或禁选项。只展示已选中的真实核价。
- 续采直接使用本次工作副本。若只有归档，指定归档内的采集运行目录为 SRC，在另一个私有父目录下使用同一运行目录名创建 RUN。执行 `"$PY" -B scripts/cache.py "$SRC" --restore "$RUN"`。原目录和旧报告保持不变。复用搜索结果时使用同一平台与检索词，口径改变另建任务。归档名、商品 ID、店铺、标签或图片顺序变化先检查，禁止跨款套用。
- 要求现价时在**另一个新工作副本**的恢复命令增加 `--refresh-prices "$ID"`。只重新核指定商品的代表规格。要扩充已有评价则用 `--extend-reviews "$ID"`，再按需要的模式执行。先核对顺序与已存前缀再扩充，内容变化分批保留，不能拼接不同列表。遇到旧任务有未解决的交接或错误，先处理该断点。不能通过更换副本解除限制。
- 跨批次引用的图文与参数按原时间表述。有变更迹象时核对原商品，不能用缓存证明当前页面仍未变化。旧图、旧价、旧评价不标为新采。对未存具体核价时间的旧记录注明历史时间未单列。

## 一轮一条命令

在安全可写的临时父目录下选一个尚不存在、名称唯一的绝对路径 `RUN`。命令是示意，按步骤读取结果再决定下一轮。管道开启 `set -o pipefail`。`ego.py` 只生成当前轮的 JavaScript，由 `ego-browser nodejs` 执行。生成器将输入作为 JSON 数据，勿拼接网页内容到 shell 或脚本。

```sh
set -o pipefail
python3 -B scripts/ego.py probe
python3 -B scripts/ego.py start "$RUN" | ego-browser nodejs
```

- 搜索用 `python3 -B scripts/ego.py search "$RUN" "$QUERY" | ego-browser nodejs`。按页面核对 `cards.json` 的 query、rows、去重数及缺失字段。仅处理当前加载的一个结果列表，勿称为全市场。更多页需在同空间检查可见分页并保留页码、原位次，逐页去重。不同词独立保存。推广跳转只读取卡片商品 ID，核对节点 ID 后生成标准商品链接。
- 详情用 `python3 -B scripts/ego.py product "$RUN" "$URL" --page "$PAGE" | ego-browser nodejs`。每次一个商品，复用上轮工作页。首轮 PAGE 默认 p1，遇扩展接管会按 EGO 提示用空白页，后续读取输出中的真实工作页，如 p2。用户给短链，先在 EGO 确认落地商品，再传 https 标准商品链接。脚本只接受 item.taobao.com 或 detail.tmall.com 的 /item.htm 和单一数字 id。
- 不传采样选项即标准模式。可显式传 `--mode light`、`--mode standard` 或 `--mode deep`。默认上限依次为每款 20/40/100 条评价和 2/3/6 个代表规格。用户另有具体要求时才覆盖 `--limit`（1 至 500）与 `--variants`（1 至 60）。先满足实际所需范围，未覆盖的组合保留缺口。按当前可见列表取前 N 条，逐批写入，行数不足标明原始停止原因和实际样本。列表有冲突、少量反馈可能影响决策时，再评估是否需要补样。
- 每个 RUN 串行操作。默认 `--interval 3`（秒）和 `--budget 16`（每轮主动操作次数）。计入页面跳转、必要滚动、悬停、点击和额外单图读取。已加载资源、只读 DOM、离线分析及浏览器自动加载的子请求不按主动操作计数。间隔不会代替内容就绪检查。数值是本地资源预算，不能推断网站阈值。避免并发或循环。
- 预算用尽出现 budget_pause，核对已保存的文件后才可使用同模式和相同抽样上限，附加 `--continue-round` 接续该商品。该标记仅处理预算，不能接回人工验证。activity.json 记录上次操作时间。若有 .round.lock 先查是否有活动进程，不自动清锁。旧指令不能重放。
- 成功核对全部所需页面结果后另起一轮 `python3 -B scripts/ego.py finish "$RUN" | ego-browser nodejs`，确认结束。报错未解决、用户接管或需要人工操作时不执行 finish。

## 批量、续采与手动接回

在新任务的搜索或指定链接核对后，将用户确认或依任务选出的名单按顺序存为 JSON 数组，元素为标准链接或带 url 和 id 的对象。传入上轮实际工作页。一次只运行一轮，先读结果再继续。

```sh
python3 -B scripts/progress.py plan "$RUN" "$SHORTLIST" --page "$PAGE"
python3 -B scripts/progress.py status "$RUN"
python3 -B scripts/ego.py preview "$RUN"
python3 -B scripts/ego.py next "$RUN" | ego-browser nodejs
```

- plan 固定 1 至 26 个不同商品 ID，不能换序。若接回 V1.0，先检查原目录和任务空间，导入时仅在真实交接状态下附加 `--blocked-id "$ID"`。已有 plan 只读 status。每个任务一次只允许一位写入者，禁止并发生成或重放旧轮次。
- 默认先过滤不可用和装饰选项，只对可识别的颜色变化合组，保留其他差异。优先覆盖新的材质、容量、功能、件数，最后按原序和已选颜色选代表款。纯颜色不代表同价。selection.json 保留选取位置和遗漏组数。多属性、特殊优惠或组合不明时先检查，指定组合优先。
- `--images-first` 把图文、选项留在 meta.json。查看后按原选项位置从 1 开始选代表规格，如 `python3 -B scripts/ego.py next "$RUN" --pick 1,3 | ego-browser nodejs`。如需全量先确认范围。仅报告实际核过的组合。默认 next 执行下一件尚未完成且无异常文件的商品，跳过已完成阶段。sku-progress.json 保留已选项，复用时核对标签和顺序。复查未覆盖款式。
- checkpoint.json 与 events.jsonl 存阶段时间、商品 ID、工作页、停因。实际文件优先，空目录不算完成。inspect 非空表示已有异常记录，核对后按原 URL 用 `product "$RUN" "$URL" --page "$PAGE" --retry-stage images`，或明确指定 sku、reviews。原阶段另存 .attempt 目录，回到 status 再决定。勿把未采完的评价当作全量。
- 顶层登录、滑块、可见验证 iframe 时自动交接。遇到 awaiting_user，或用户主动接管，**停止全部浏览器动作**。向用户说明实际可见提示，只有用户确认可接回时才加 `--resume-confirmed`。例如 `python3 -B scripts/ego.py next "$RUN" --resume-confirmed --pick 1,3 | ego-browser nodejs`。搜索中断则传原词执行 search 并加同一标记。先核对页面、域名及 ID，验证仍在就再次交还。即使部分标题、选项或价格可见，出现“系统检测到当前访问存在异常”或“商品详情页将在一段时间后自动恢复”也按访问异常处理，交还原页，保留断点并等待恢复，不要求再次登录。仅有“页面访问出现了问题”及反馈入口时按访问异常处理，不要求用户扫码或反复验证。access_error 待人工确认原页面恢复后再继续。出现访问异常的商品恢复后，第一轮必须执行 `python3 -B scripts/ego.py next "$RUN" --resume-confirmed --check-only | ego-browser nodejs`。只查看当前页，不跳转、不点规格、不翻评价。若已能读取标题、价格、选项和评价入口，再按目标单独选取有代表性的容量、材质、盖型。看到站点错误或遮挡就停下。不要声称已判明平台限制的具体原因。
- 排查先分层。工具连不上时查 CLI 与应用。能连上但原页手动也报错时，先等站点恢复，持续异常可由用户联系平台支持。手动可读、只读检查失败时核对页面结构和权限。只在切换选项时出错则停在已存断点，后续按代表组合逐项核价。不从一次拦截推断账号、设备或网络出了问题，不清除登录态，不换浏览器绕过。
- 若报错、页面改变或空间被关闭，先停止并查当前空间状态。仅当原空间确实已关闭、已获用户明确续采授权且没有未解决的站点拦截时，按 EGO 指南重建同名空间，访问原商品并核对 ID 后继续。禁止切换工具或空间规避验证。不要把当前访问异常记成无评价。
- 断点长期保存时，使用阶段交付归档的 `02-复算材料/批次/采集/原运行目录名`。复制到独立可写的私有父目录，保持原运行目录名以匹配任务空间，切勿就地修改归档。用户只查进度时仅读取 status，不接管 EGO。

### 核价时规格被底栏挡住

先停止点选，用 `python3 -B scripts/progress.py status "$RUN"` 查原断点。`inspect_current_page` 只说明需要检查页面。遇到登录、验证、拒绝访问、限流、用户接管或原因不明时，按[暂停规则](fields.md#采集和暂停)停止联网，不能用下面的命令试探。

1. **确认断点。** 仅适用于 EGO 整款采集，`event` 为 `stage=sku`、`status=failed`、`reason=inspect_current_page`。确认 `next` 指向原商品且该款 `inspect` 为空。禁选、缺货或无法核对商品时停下，保留缺口。
2. **露出选项。** 确认原商品页正常、目标规格可选且只被固定底栏挡住后，按 EGO 指南用 `task.handOff()` 交还原页并结束本轮。请用户把目标滚到页面中央，保留原标签页。收到明确接回确认后，才用 `takeOverTaskSpace` 接回原空间。核对工作页、商品 ID 和选项，仍被遮挡或页面变化就停。
3. **只读检查原页。** 运行 `python3 -B scripts/ego.py next "$RUN" --check-only | ego-browser nodejs`。手动交还页面不会改变本地的 `failed` 断点，此处不加 `--resume-confirmed`。检查成功且状态为 `checked` 才继续。
4. **沿用原选择。** 核对并保留 `sku-progress.json` 中的商品、选项顺序和已核标签。默认标准模式运行 `python3 -B scripts/ego.py next "$RUN" | ego-browser nodejs`，脚本会复用已核项。若还没有进度文件，沿用原来的 `--pick`（如有）。自定义模式和采样上限保持不变。不要用 `--retry-stage sku` 重采。核对 `skus.json` 中的选中项、价签和核价时间，仍未核实的留待核。

## 采样约定和局限

每款在 `RUN/商品ID` 内。优先使用当前主图和已加载图片，缺图才悬停或单独读取。相同资源与尺寸复用内容并保留原图序。images-progress.json、sku-progress.json、reviews-progress.json 分别保留阶段内结果。检查点不代表该阶段已完成。`meta.json` 对应标题、链接、商家、参数、可选项、图序和来源，`m1`、`d1` 等为原始图像字节。只取当前商品轮播和图文详情中属于该页的图片，不含推荐区。先读页面已加载的所选图片，需要时才从同一页面读取所示商品图。检查懒加载占位、缩略图、重复视频封面、尺寸与最后一屏。详情中的活动和规则页保留位置，分析时单列。

`skus.json` 的 verified 表示该选项显示选中并有价格文本。多属性商品要检查 selected 是否覆盖所需属性，补核目标组合及价格范围，未核不得称为完整组合或成交价。检查未被遍历的选项，过滤装饰性文案。`reviews.json` 只保留默认排序可见文本、日期、已购规格和追评等，核对折叠提示和停止原因。无新增可见记录不能推断到达所有评价的末尾。

若页面明确提示访问频繁、异常或请求被拒绝，停止本轮，保留记录。不可切换工具、账号或自动重试。页面结构变更、ID 不一致、缺少图文或按钮时，用同一任务页 snapshot 核对当前 DOM 后按指南补采。明细没有可确认数据时明确报告缺口。禁止把另一个商品、推荐区、促销文案或历史批次直接补入本次实采。
