import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui

BarWidget {
  id: root
  moduleName: "rightfast.warbler"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight
  property string mode: "idle"
  readonly property bool recording: mode === "local" || mode === "research"
  property bool popupOpen: false
  function close() { popupOpen = false }
  function launch(arg) {
    close()
    if (["", "1", "2", "5", "s"].indexOf(arg) < 0) return
    root.bar.run("~/.local/bin/warbler" + (arg === "" ? "" : " --clip=" + arg))
  }
  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }
  FileView {
    path: Quickshell.env("HOME") + "/.local/state/warbler/status"
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: {
      const value = text().trim()
      root.mode = value === "research" || value === "local" ? value : "idle"
    }
  }
  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.recording ? "󱗆 ●" : "󱗆"
    active: root.recording
    tooltipText: strings.t(root.recording ? root.mode : "idle")
    onPressed: function(mouseButton) {
      if (root.recording || mouseButton === Qt.RightButton) root.popupOpen = !root.popupOpen
      else root.launch("")
    }
  }
  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(276))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)
    Column {
      id: column
      width: parent.width
      spacing: Style.space(8)
      Text {
        textFormat: Text.PlainText
        width: parent.width
        wrapMode: Text.Wrap
        color: Commons.Color.popups.text
        font.family: Style.font.family
        font.pixelSize: Style.font.body
        text: root.recording ? strings.t(root.mode) : "Warbler"
      }
      Row {
        visible: root.recording
        width: parent.width
        Repeater {
          model: [1,2,5]
          Button {
            required property int modelData
            width: parent.width / 3
            text: strings.t("clip").arg(Commons.I18n.formatNumber(modelData))
            onClicked: root.launch(String(modelData))
          }
        }
      }
      Button {
        visible: root.recording
        width: parent.width
        text: strings.t("pick")
        onClicked: root.launch("s")
      }
      Button {
        width: parent.width
        text: strings.t("open")
        onClicked: root.launch("")
      }
    }
  }
}
